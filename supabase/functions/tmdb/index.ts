// Supabase Edge Function "tmdb": read-only TMDB proxy for CineMatch.
// Public read-only endpoint: the frontend sends the Supabase publishable key, not a user JWT.
// Keep TMDB_READ_TOKEN in Supabase Function Secrets; never expose it to the browser.
// Controls: strict origin allow-list, GET/OPTIONS only, action/parameter allow-list,
// per-IP best-effort rate limit, short cache, upstream timeout, and capped results.
const ALLOWED = [
  "https://sevanth08.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
  "http://localhost:8000",
  "http://localhost:3000",
  "http://127.0.0.1:5500"
];
const LIMIT = 60, WINDOW_MS = 60_000, CACHE_MS = 300_000, MAX_KEYS = 2000;
const hits = new Map<string, number[]>();
const cache = new Map<string, { t: number; body: string }>();

function limited(ip: string, now: number): number {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(ip, recent);
    return Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > MAX_KEYS) {
    for (const [key, times] of hits) {
      if (now - times[times.length - 1] > WINDOW_MS) hits.delete(key);
    }
  }
  return 0;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const allowedOrigin = ALLOWED.includes(origin);
  const cors = {
    "Access-Control-Allow-Origin": allowedOrigin ? origin : ALLOWED[0],
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Vary": "Origin"
  };
  const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: {
        ...cors,
        "Content-Type": "application/json",
        "Cache-Control": status === 200 ? "public, max-age=300" : "no-store",
        ...extra
      }
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  if (!allowedOrigin) return json({ error: "Origin not allowed" }, 403);

  const now = Date.now();
  const ip = req.headers.get("cf-connecting-ip")
    ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim()
    ?? "unknown";
  const retryAfter = limited(ip, now);
  if (retryAfter) {
    return json({ error: "Too many requests. Please slow down." }, 429, {
      "Retry-After": String(retryAfter)
    });
  }

  const token = Deno.env.get("TMDB_READ_TOKEN");
  if (!token) return json({ error: "TMDB_READ_TOKEN secret is missing in Supabase." }, 500);

  const query = new URL(req.url).searchParams;
  const rawIds = (key: string) => query.get(key) ?? "";
  const validIds = (value: string) => /^[0-9,|]{1,60}$/.test(value);
  const page = Math.min(3, Math.max(1, Number.parseInt(query.get("page") ?? "1", 10) || 1));
  const params = new URLSearchParams({
    language: "en-US",
    include_adult: "false",
    page: String(page)
  });

  let path: string;
  const action = query.get("action") ?? "";
  if (action === "details") {
    const id = query.get("id") ?? "";
    if (!/^\\d{1,12}$/.test(id)) return json({ error: "Invalid movie ID." }, 400);
    path = `/movie/${id}`;
    params.set("append_to_response", "credits,videos,similar,recommendations,watch/providers");
    params.set("region", "IN");
  } else if (action === "trending") {
    path = "/trending/movie/week";
  } else if (action === "search") {
    // deno-lint-ignore no-control-regex
    const searchText = (query.get("q") ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 100);
    if (!searchText) return json({ error: "Missing search text." }, 400);
    path = "/search/movie";
    params.set("query", searchText);
  } else if (action === "discover") {
    path = "/discover/movie";
    params.set("sort_by", "popularity.desc");
    params.set("vote_count.gte", "100");
    const withGenres = rawIds("with");
    const withoutGenres = rawIds("without");
    const minRatingText = query.get("minr");
    if (withGenres && !validIds(withGenres)) return json({ error: "Invalid genre filter." }, 400);
    if (withoutGenres && !validIds(withoutGenres)) return json({ error: "Invalid exclusion filter." }, 400);
    if (withGenres) params.set("with_genres", withGenres);
    if (withoutGenres) params.set("without_genres", withoutGenres);
    if (minRatingText !== null) {
      const rating = Number(minRatingText);
      if (!Number.isFinite(rating) || rating < 0 || rating > 10) {
        return json({ error: "Rating must be between 0 and 10." }, 400);
      }
      params.set("vote_average.gte", String(rating));
    }
  } else {
    return json({ error: "Unknown action." }, 400);
  }

  const cacheKey = `${path}?${params.toString()}`;
  const cached = cache.get(cacheKey);
  if (cached && now - cached.t < CACHE_MS) return json(cached.body);

  try {
    const upstream = await fetch(`https://api.themoviedb.org/3${cacheKey}`, {
      headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(8000)
    });
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      console.error("TMDB upstream returned", upstream.status, detail.slice(0, 300));
      return json({ error: upstream.status === 401 || upstream.status === 403
        ? "TMDB rejected the configured API token. Check TMDB_READ_TOKEN."
        : "TMDB request failed. Please try again." }, 502);
    }

    const data = await upstream.json();
    const mapMovie = (movie: any) => ({
      id: movie.id,
      title: movie.title,
      year: (movie.release_date ?? "").slice(0, 4),
      rating: movie.vote_average,
      votes: movie.vote_count,
      overview: movie.overview,
      genre_ids: movie.genre_ids ?? [],
      genres: movie.genres ?? [],
      poster_path: movie.poster_path ?? null,
      backdrop_path: movie.backdrop_path ?? null
    });
    const payload = action === "details"
      ? {
          movie: {
            ...mapMovie(data),
            original_title: data.original_title,
            tagline: data.tagline,
            runtime: data.runtime,
            status: data.status,
            release_date: data.release_date,
            original_language: data.original_language,
            budget: data.budget,
            revenue: data.revenue,
            production_companies: (data.production_companies ?? []).slice(0, 5),
            production_countries: (data.production_countries ?? []).slice(0, 4),
            spoken_languages: (data.spoken_languages ?? []).slice(0, 4),
            credits: {
              cast: (data.credits?.cast ?? []).slice(0, 10).map((person: any) => ({
                id: person.id, name: person.name, character: person.character,
                profile_path: person.profile_path
              })),
              crew: (data.credits?.crew ?? []).filter((person: any) =>
                ["Director", "Writer", "Screenplay"].includes(person.job)
              ).slice(0, 8).map((person: any) => ({
                id: person.id, name: person.name, job: person.job
              }))
            },
            trailers: (data.videos?.results ?? [])
              .filter((video: any) => video.site === "YouTube" && ["Trailer", "Teaser"].includes(video.type))
              .sort((a: any, b: any) => Number(b.official) - Number(a.official))
              .slice(0, 5)
              .map((video: any) => ({ id: video.id, key: video.key, name: video.name, type: video.type, official: video.official })),
            similar: (data.similar?.results ?? []).slice(0, 8).map(mapMovie),
            recommendations: (data.recommendations?.results ?? []).slice(0, 8).map(mapMovie),
            watch_providers: data["watch/providers"]?.results?.IN ?? null
          }
        }
      : {
          results: (data.results ?? []).slice(0, 18).map(mapMovie)
        };
    const body = JSON.stringify(payload);

    if (cache.size >= 200) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(cacheKey, { t: now, body });
    return json(body);
  } catch (error) {
    console.error("TMDB proxy request failed", error);
    return json({ error: "TMDB is temporarily unreachable. Please try again." }, 502);
  }
});
