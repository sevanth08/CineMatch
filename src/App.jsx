import { useCallback, useEffect, useMemo, useState } from "react";
import { catalogue, catalogueGenres, catalogueThemes, recommendFromCatalogue } from "./data/catalogue.js";
import { supabase, supabaseReady } from "./lib/supabase.js";

const EDGE_BASE = String(window.CINEMATCH_CONFIG?.SUPABASE_URL || "").replace(/\/$/, "");
const API_KEY = window.CINEMATCH_CONFIG?.SUPABASE_PUBLISHABLE_KEY || "";
const IMAGE_BASE = "https://image.tmdb.org/t/p/w500";
const HERO_VIDEO = `${import.meta.env.BASE_URL}assets/107142-675298847.mp4`;
const GENRES = {28:"Action",12:"Adventure",16:"Animation",35:"Comedy",80:"Crime",99:"Documentary",18:"Drama",10751:"Family",14:"Fantasy",36:"History",27:"Horror",10402:"Music",9648:"Mystery",10749:"Romance",878:"Sci-Fi",53:"Thriller",10752:"War"};
const MOODS = [
  {id:"feelgood",label:"Feel-good",genres:[35,10751,10402],without:"27,53,80,10752",rating:6.8,icon:"☀"},
  {id:"laugh",label:"Laugh out loud",genres:[35],without:"18,27,53,10752",rating:6.5,icon:"笑"},
  {id:"romantic",label:"Romantic",genres:[10749],without:"27,53,28",rating:6.8,icon:"♡"},
  {id:"heartfelt",label:"Heartfelt",genres:[18,10749],without:"27,28,53",rating:7.5,icon:"✦"},
  {id:"edge",label:"Edge of my seat",genres:[53,9648],without:"10751,16,35",rating:6.8,icon:"◉"},
  {id:"mind",label:"Mind-bending",genres:[878,9648],without:"10751,16,35",rating:7.2,icon:"⌘"},
  {id:"adrenaline",label:"Adrenaline",genres:[28,12],without:"10751,16,10749",rating:6.6,icon:"↗"},
  {id:"epic",label:"Epic escape",genres:[14,12,878],without:"27,18,99",rating:6.8,icon:"✧"},
  {id:"spooky",label:"Spooky night",genres:[27],without:"35,10751,16",rating:6.2,icon:"☾"}
];

async function movieRequest(params) {
  if (!EDGE_BASE || !API_KEY) throw new Error("The movie service is not configured yet.");
  const url = new URL(EDGE_BASE + "/functions/v1/tmdb");
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url, { headers: { apikey: API_KEY } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "The movie service could not complete that request.");
  return body.results || [];
}

function movieMeta(movie) {
  return [movie.year || (movie.release_date || "").slice(0, 4), movie.rating ? "★ " + Number(movie.rating).toFixed(1) : ""].filter(Boolean).join(" · ");
}

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem("cm-theme") || "noir");
  const [user, setUser] = useState(null);
  const [watchlist, setWatchlist] = useState([]);
  const [mood, setMood] = useState(null);
  const [moodMovies, setMoodMovies] = useState([]);
  const [trending, setTrending] = useState([]);
  const [trendingMessage, setTrendingMessage] = useState("Loading this week’s films…");
  const [search, setSearch] = useState("");
  const [searchMovies, setSearchMovies] = useState([]);
  const [searchMessage, setSearchMessage] = useState("");
  const [moodMessage, setMoodMessage] = useState("");
  const [loadingMood, setLoadingMood] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [favourites, setFavourites] = useState([]);
  const [selectedThemes, setSelectedThemes] = useState([]);
  const [genre, setGenre] = useState("");
  const [recommendations, setRecommendations] = useState([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [activeMovie, setActiveMovie] = useState(null);
  const [notice, setNotice] = useState("");

  const results = useMemo(() => recommendFromCatalogue(favourites, selectedThemes, genre), [favourites, selectedThemes, genre]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("cm-theme", theme);
  }, [theme]);

  const refreshWatchlist = useCallback(async (currentUser) => {
    if (!supabase || !currentUser) { setWatchlist([]); return; }
    const { data, error } = await supabase.from("watchlist")
      .select("tmdb_id,title,poster_path,year,created_at")
      .order("created_at", { ascending: false });
    if (error) { setNotice("Your watchlist could not be loaded."); return; }
    setWatchlist(data || []);
  }, []);

  useEffect(() => {
    let alive = true;
    if (!supabase) return undefined;
    // Supabase exchanges the OAuth callback code for a session during client
    // initialization (PKCE). Restore it before rendering account-specific data.
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      if (error) {
        console.error("CineMatch session restore failed:", error);
        setNotice("Sign-in could not be completed. Please try signing in again.");
        return;
      }
      const current = data.session?.user || null;
      setUser(current);
      if (current) refreshWatchlist(current);
      // Remove one-time OAuth callback parameters only after Supabase has
      // processed them, so refreshes do not replay stale credentials.
      if (window.location.search.includes("code=") || window.location.hash.includes("access_token=") || window.location.hash.includes("error=")) {
        window.history.replaceState(null, document.title, window.location.pathname);
      }
    }).catch((error) => {
      if (!alive) return;
      console.error("CineMatch session restore failed:", error);
      setNotice("Sign-in could not be completed. Please refresh and try again.");
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      const current = session?.user || null;
      setUser(current);
      // Defer Supabase queries until after the auth callback returns.
      Promise.resolve().then(() => current ? refreshWatchlist(current) : setWatchlist([]));
      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("recovery");
        setAuthOpen(true);
        setAuthMessage("Choose a new password for your account.");
      }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [refreshWatchlist]);

  useEffect(() => {
    let alive = true;
    movieRequest({action:"trending"})
      .then((items) => {
        if (!alive) return;
        setTrending(items);
        setTrendingMessage(items.length ? "" : "TMDB returned no trending films. Please try again shortly.");
      })
      .catch((error) => {
        if (!alive) return;
        setTrendingMessage(error.message || "Trending films are temporarily unavailable.");
      });
    return () => { alive = false; };
  }, []);

  const loadMood = async (selectedMood) => {
    setMood(selectedMood);
    setLoadingMood(true);
    setMoodMessage("Finding films for your " + selectedMood.label.toLowerCase() + " mood…");
    try {
      const items = await movieRequest({
        action:"discover",
        with:selectedMood.genres.join("|"),
        without:selectedMood.without,
        minr:String(selectedMood.rating)
      });
      setMoodMovies(items);
      setMoodMessage(items.length + " films picked for this mood.");
    } catch (error) {
      setMoodMovies([]);
      setMoodMessage(error.message || "Could not load this mood right now.");
    } finally { setLoadingMood(false); }
  };

  const runSearch = async (event) => {
    event.preventDefault();
    const query = search.trim();
    if (!query) { setSearchMessage("Type a film title to search."); return; }
    setLoadingSearch(true);
    setSearchMessage("Searching the film archive…");
    try {
      const items = await movieRequest({action:"search",q:query});
      setSearchMovies(items);
      setSearchMessage(items.length ? "" : "No films found. Try another title.");
    } catch (error) { setSearchMessage(error.message); }
    finally { setLoadingSearch(false); }
  };

  const toggleWatchlist = async (movie) => {
    if (!user || !supabase) {
      setAuthMode("signin"); setAuthOpen(true);
      setAuthMessage("Sign in to save films to your watchlist.");
      return;
    }
    const exists = watchlist.some((item) => Number(item.tmdb_id) === Number(movie.id));
    const { error } = exists
      ? await supabase.from("watchlist").delete().eq("tmdb_id", movie.id)
      : await supabase.from("watchlist").insert({
          tmdb_id:movie.id, title:String(movie.title).slice(0,300),
          poster_path:movie.poster_path || null,
          year:Number((movie.year || movie.release_date || "").slice?.(0,4)) || null
        });
    if (error && error.code !== "23505") { setNotice("Could not update your watchlist. Please try again."); return; }
    await refreshWatchlist(user);
    setNotice(exists ? "Removed from your watchlist." : "Added to your watchlist.");
  };

  const submitAuth = async (event) => {
    event.preventDefault();
    if (!supabase) { setAuthMessage("Supabase is not configured. Browsing still works."); return; }
    if ((authMode !== "recovery" && !email.trim()) || (authMode !== "reset" && password.length < 8)) {
      setAuthMessage(authMode === "reset" ? "Enter your email address." : "Enter a password with at least 8 characters.");
      return;
    }
    setAuthBusy(true); setAuthMessage("");
    try {
      let result;
      if (authMode === "signup") result = await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:window.location.origin + window.location.pathname}});
      else if (authMode === "reset") result = await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin + window.location.pathname});
      else if (authMode === "recovery") result = await supabase.auth.updateUser({password});
      else result = await supabase.auth.signInWithPassword({email:email.trim(),password});
      if (result.error) throw result.error;
      setAuthMessage(authMode === "signup" ? "Account created. Check your email if confirmation is enabled." : authMode === "reset" ? "Password reset link sent. Check your inbox." : authMode === "recovery" ? "Password updated successfully." : "Signed in.");
      if (authMode === "signin" || authMode === "recovery") { setAuthOpen(false); setPassword(""); }
    } catch (error) { setAuthMessage(error.message || "Authentication failed. Try again."); }
    finally { setAuthBusy(false); }
  };

  const signInGoogle = async () => {
    if (!supabase) { setAuthMessage("Supabase is not configured."); return; }
    setAuthBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider:"google",
      options:{redirectTo:window.location.origin + window.location.pathname}
    });
    if (error) setAuthMessage(error.message);
    setAuthBusy(false);
  };

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut({scope:"local"});
    if (error) setNotice(error.message);
  };

  const toggleTheme = () => setTheme((current) => current === "noir" ? "technicolor" : "noir");
  const isSaved = (movie) => watchlist.some((item) => Number(item.tmdb_id) === Number(movie.id));

  return <div className="app-shell">
    <header className="site-header">
      <a className="wordmark" href="#top" aria-label="CineMatch home">CINE<span>MATCH</span><i>®</i></a>
      <nav className="main-nav" aria-label="Main navigation">
        <a href="#discover">Discover</a><a href="#trending">Trending</a><a href="#taste">Your taste</a><a href="#watchlist">Watchlist</a>
      </nav>
      <div className="header-actions">
        <button className="icon-button theme-toggle" onClick={toggleTheme} aria-label="Switch colour theme">{theme === "noir" ? "◐" : "◑"}</button>
        {user ? <><span className="user-label">{user.email}</span><button className="button button-quiet" onClick={signOut}>Sign out</button></> :
          <button className="button button-outline" onClick={() => {setAuthMode("signin");setAuthOpen(true);setAuthMessage("");}}>Sign in</button>}
      </div>
    </header>

    <main id="top">
      <section className="hero">
        <video className="hero-video" autoPlay muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1} onError={(event) => { event.currentTarget.hidden = true; }}>
          <source src={HERO_VIDEO} type="video/mp4" />
        </video>
        <div className="hero-copy">
          <p className="eyebrow"><span></span> YOUR PERSONAL FILM CLUB</p>
          <h1>Find the film<br/><em>you feel like.</em></h1>
          <p className="hero-description">Less scrolling. Better stories. Discover something worth staying in for.</p>
          <a className="button button-gold" href="#discover">Explore the collection <span>↗</span></a>
        </div>
        <div className="hero-art" aria-label="Cinematic film poster collage">
          <div className="poster poster-one"><span>01 / THE UNKNOWN</span><b>THE<br/>NEXT<br/><i>FRAME</i></b></div>
          <div className="poster poster-two"><span>02 / THE FEELING</span><b>STORIES<br/>STAY WITH<br/><i>YOU.</i></b></div>
          <div className="poster poster-three"><span>03 / YOUR PICK</span><b>MAKE IT<br/><i>A NIGHT.</i></b></div>
          <div className="orbit orbit-one"></div><div className="orbit orbit-two"></div>
        </div>
        <div className="hero-foot"><span>EST. FOR THE LOVE OF FILM</span><span>SCROLL TO DISCOVER ↓</span><span>01 — 04</span></div>
      </section>

      <section className="section mood-section" id="discover">
        <div className="section-heading"><div><p className="eyebrow">01 / START WITH A FEELING</p><h2>What's the <em>mood?</em></h2></div><p>Pick a feeling. We'll find a story<br/>that meets you there.</p></div>
        <div className="mood-grid">
          {MOODS.map((item) => <button key={item.id} className={"mood-tile " + (mood?.id === item.id ? "selected" : "")} onClick={() => loadMood(item)}>
            <span className="mood-symbol">{item.icon}</span><span>{item.label}</span><b>↗</b>
          </button>)}
        </div>
        {moodMessage && <p className="status-line" role="status">{moodMessage}</p>}
        {loadingMood && <div className="poster-grid">{[1,2,3,4,5].map((n)=><div className="skeleton-poster" key={n}/>)}</div>}
        {!loadingMood && moodMovies.length > 0 && <MovieGrid movies={moodMovies} saved={isSaved} onSave={toggleWatchlist} onDetails={setActiveMovie}/>}
      </section>

      <section className="section trending-section" id="trending">
        <div className="section-heading"><div><p className="eyebrow">02 / THE CROWD IS WATCHING</p><h2>In the <em>spotlight.</em></h2></div><p>What's making waves this week.<br/>Your next obsession might be here.</p></div>
        {trending.length ? <MovieGrid movies={trending} saved={isSaved} onSave={toggleWatchlist} onDetails={setActiveMovie}/> : <p className="muted-copy" role="status">{trendingMessage}</p>}
      </section>

      <section className="section search-section" id="search">
        <div className="section-heading"><div><p className="eyebrow">03 / YOU NAME IT</p><h2>Looking for <em>something?</em></h2></div><p>Search the film archive<br/>and follow your curiosity.</p></div>
        <form className="search-form" onSubmit={runSearch}><span>⌕</span><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search a title…" aria-label="Search films" maxLength={100}/><button type="submit" disabled={loadingSearch}>{loadingSearch?"Searching…":"Search ↗"}</button></form>
        {searchMessage && <p className="status-line" role="status">{searchMessage}</p>}
        {searchMovies.length > 0 && <MovieGrid movies={searchMovies} saved={isSaved} onSave={toggleWatchlist} onDetails={setActiveMovie}/>}
      </section>

      <section className="section taste-section" id="taste">
        <div className="section-heading"><div><p className="eyebrow">04 / THE PERSONAL TOUCH</p><h2>Your taste, <em>your cinema.</em></h2></div><p>A little about what you love.<br/>We'll find the common thread.</p></div>
        <div className="taste-panel">
          <div className="taste-field"><label htmlFor="favourite">Films you love <small>UP TO THREE</small></label><div className="favourite-entry"><input id="favourite" list="catalogue-titles" placeholder="Start typing a film…" onKeyDown={(e)=>{if(e.key==="Enter"){e.preventDefault();addFavourite(e.currentTarget.value);e.currentTarget.value="";}}}/><datalist id="catalogue-titles">{catalogue.map((movie)=><option key={movie.title} value={movie.title}/>)}</datalist><button className="button button-outline" onClick={()=>{const input=document.getElementById("favourite");addFavourite(input.value);input.value="";}}>Add film +</button></div>
            <div className="selected-chips">{favourites.map((title)=><button key={title} onClick={()=>setFavourites((old)=>old.filter((item)=>item!==title))}>{title} ×</button>)}</div>
          </div>
          <div className="taste-field"><label>Pick your themes <small>CHOOSE A FEW</small></label><div className="theme-chips">{catalogueThemes.map((item)=><button key={item} className={selectedThemes.includes(item)?"active":""} onClick={()=>setSelectedThemes((old)=>old.includes(item)?old.filter((x)=>x!==item):[...old,item])}>{item}</button>)}</div></div>
          <div className="taste-bottom"><label htmlFor="genre">Narrow by genre</label><select id="genre" value={genre} onChange={(e)=>setGenre(e.target.value)}><option value="">Any genre</option>{catalogueGenres.map((item)=><option key={item}>{item}</option>)}</select><button className="button button-gold" onClick={()=>setRecommendations(results)}>Find my films ↗</button></div>
        </div>
        {recommendations.length > 0 && <div className="recommendation-list"><div className="eyebrow">YOUR PERSONAL SHORTLIST · SAMPLE CATALOGUE</div>{recommendations.map((item)=><article key={item.title} className="recommendation"><div><h3>{item.title}</h3><p>{item.year} · {item.genres.join(" / ")} · Directed by {item.director}</p><small>{item.reasons.join(" · ") || "Shares signals with your selected taste."}</small></div><span>{Math.round(item.score*100)}<small> FIT</small></span></article>)}</div>}
      </section>

      <section className="section watchlist-section" id="watchlist">
        <div className="section-heading"><div><p className="eyebrow">05 / SAVE FOR LATER</p><h2>Your <em>watchlist.</em></h2></div><p>{user ? "A little library of films for another night." : "Sign in to keep your saved films close."}</p></div>
        {!user ? <button className="button button-outline" onClick={()=>{setAuthMode("signin");setAuthOpen(true);}}>Sign in to view your watchlist ↗</button> :
          watchlist.length ? <div className="watchlist-list">{watchlist.map((item)=><div className="watchlist-row" key={item.tmdb_id}><span>{item.title}</span><small>{item.year || "—"}</small><button onClick={()=>toggleWatchlist({id:item.tmdb_id,title:item.title,year:item.year,poster_path:item.poster_path})}>Remove</button></div>)}</div> :
          <p className="muted-copy">Nothing saved yet. Add a film from Discover or Trending.</p>}
      </section>
    </main>

    <footer className="site-footer"><a className="wordmark" href="#top">CINE<span>MATCH</span><i>®</i></a><p>For the love of the next great story.</p><small>Movie data provided by TMDB. This product is not endorsed or certified by TMDB.</small><span>© 2026 CINEMATCH · BUILT BY SEVANTH</span></footer>

    {notice && <button className="toast" onClick={()=>setNotice("")} role="status">{notice} <b>×</b></button>}
    {authOpen && <div className="modal-backdrop" onMouseDown={(e)=>{if(e.target===e.currentTarget)setAuthOpen(false);}}><section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button className="modal-close" onClick={()=>setAuthOpen(false)} aria-label="Close">×</button><p className="eyebrow">YOUR PERSONAL FILM CLUB</p><h2 id="auth-title">{authMode==="signup"?"Create your account":authMode==="reset"?"Reset password":"Welcome back."}</h2><p className="muted-copy">Save films and keep your watchlist in sync.</p>
      {authMode!=="reset" && <button className="button button-outline google-button" onClick={signInGoogle} disabled={authBusy}>Continue with Google</button>}
      <div className="auth-divider"><span>OR WITH EMAIL</span></div>
      <form onSubmit={submitAuth}>{authMode!=="recovery" && <label>Email<input type="email" autoComplete="email" value={email} onChange={(e)=>setEmail(e.target.value)} required/></label>}
        {authMode!=="reset" && <label>{authMode==="recovery"?"New password":"Password"}<input type="password" autoComplete={authMode==="signin"?"current-password":"new-password"} value={password} onChange={(e)=>setPassword(e.target.value)} minLength={8} required/></label>}
        <button className="button button-gold auth-submit" disabled={authBusy}>{authBusy?"Please wait…":authMode==="signup"?"Create account":authMode==="reset"?"Send reset link":authMode==="recovery"?"Update password":"Sign in"}</button></form>
      {authMessage && <p className="status-line" role="status">{authMessage}</p>}
      <div className="auth-links">{authMode==="signin" ? <><button onClick={()=>{setAuthMode("signup");setAuthMessage("");}}>Create account</button><button onClick={()=>{setAuthMode("reset");setAuthMessage("");}}>Forgot password?</button></> : authMode!=="recovery" ? <button onClick={()=>{setAuthMode("signin");setAuthMessage("");}}>Back to sign in</button> : null}</div>
    </section></div>}

    {activeMovie && <div className="modal-backdrop" onMouseDown={(e)=>{if(e.target===e.currentTarget)setActiveMovie(null);}}><section className="movie-modal" role="dialog" aria-modal="true" aria-labelledby="movie-title"><button className="modal-close" onClick={()=>setActiveMovie(null)} aria-label="Close">×</button>{activeMovie.poster_path && <img src={IMAGE_BASE + activeMovie.poster_path} alt={"Poster for "+activeMovie.title}/>}<div><p className="eyebrow">FEATURE PRESENTATION</p><h2 id="movie-title">{activeMovie.title}</h2><p>{movieMeta(activeMovie)}</p><p>{activeMovie.overview || "No synopsis is available for this film."}</p><button className="button button-gold" onClick={()=>toggleWatchlist(activeMovie)}>{isSaved(activeMovie)?"Remove from watchlist":"Add to watchlist"}</button></div></section></div>}
  </div>;

  function addFavourite(value) {
    const match = catalogue.find((movie)=>movie.title.toLowerCase()===String(value||"").trim().toLowerCase());
    if (!match) { setNotice("Choose a title from the suggestions."); return; }
    if (favourites.includes(match.title)) { setNotice("That film is already selected."); return; }
    if (favourites.length >= 3) { setNotice("You can select up to three favourite films."); return; }
    setFavourites((old)=>[...old,match.title]);
  }
}

function MovieGrid({movies,saved,onSave,onDetails}) {
  if (!movies.length) return <p className="muted-copy">No films to show just yet.</p>;
  return <div className="poster-grid">{movies.map((movie)=> <article className="movie-card" key={movie.id}>
    <button className="poster-button" onClick={()=>onDetails(movie)} aria-label={"View details for "+movie.title}>
      {movie.poster_path ? <img src={IMAGE_BASE + movie.poster_path} alt={"Poster for "+movie.title} loading="lazy"/> : <span className="poster-fallback">CINEMATCH<br/><b>{movie.title}</b></span>}
    </button>
    <div className="movie-card-info"><h3>{movie.title}</h3><p>{movieMeta(movie)}</p><div><button onClick={()=>onDetails(movie)}>Details</button><button className={saved(movie)?"saved":""} onClick={()=>onSave(movie)}>{saved(movie)?"Saved ✓":"+ Watchlist"}</button></div></div>
  </article>)}</div>;
}

export default App;