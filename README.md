# CineMatch

A cinematic movie-discovery experience built with React, Vite, Supabase and TMDB.

## Current features

- Mood-based film discovery through the existing Supabase TMDB Edge Function.
- Search and weekly trending films.
- Expanded film files with cast, crew, runtime, genres, trailers, similar films and India streaming availability when listed by TMDB.
- Interactive trailer playback, related-film exploration and watchlist actions.
- Email/password and Google authentication through Supabase.
- A local 40-film taste-matching catalogue using genre, theme and director signals.
- Noir and Technicolor visual themes.
- Responsive layout and reduced-motion support.

## Run locally

Requirements: Node.js 20+ and npm.

\`\`\`bash
git clone https://github.com/sevanth08/CineMatch.git
cd CineMatch
npm install
npm run dev
\`\`\`

Open the local URL printed by Vite.

## Configuration

The existing \`config.js\` contains the Supabase project URL and public publishable key. These are browser-safe values. Never add a Supabase service-role/secret key or TMDB bearer token to frontend code.

The frontend calls the existing Supabase Edge Function at \`/functions/v1/tmdb\`. That function currently supports \`discover\`, \`search\` and \`trending\`. Keep its TMDB token in Supabase Function Secrets.

For local development, add \`http://localhost:5173\` to the function's allowed Origin list if it is not already present.

## GitHub Pages

Vite builds the site into \`dist/\` with the project base path \`/CineMatch/\`.

The GitHub Actions workflow in \`.github/workflows/deploy.yml\` builds and deploys the site. In repository Settings → Pages, set **Build and deployment → Source** to **GitHub Actions**. The workflow deploys on pushes to \`main\`.

## Existing implementation

The previous static application is preserved in \`legacy.html\` as a reference during the React migration. Existing SQL files and the TMDB Edge Function source are retained. No database migrations are run by the frontend build.

## Roadmap

The first React foundation retains the existing core discovery loop. Reels, Roulette, Swipe, Movie DNA, the AI assistant and Watch Together will be added in subsequent feature sprints, built on shared movie and interaction services.

## Credits

Movie metadata and posters are provided by [The Movie Database (TMDB)](https://www.themoviedb.org/). CineMatch is not endorsed or certified by TMDB.


## Hero background video

The hero video is loaded from `public/assets/city-intersection.mp4` at build time. Add the compressed city-intersection clip at that location before deploying:

```powershell
New-Item -ItemType Directory -Force public\assets
Copy-Item .\city-intersection.mp4 public\assets\city-intersection.mp4
```

The video is muted, loops, plays inline, and is hidden when the browser reports a media-loading error. A static cinematic hero remains visible as the fallback.
