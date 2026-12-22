# Deployment

`npm run build` writes everything to `dist/` (about 17 MB, nearly all of it character models). Put that folder on any static host: GitHub Pages, Netlify, Cloudflare Pages, S3, or nginx. There are no environment variables, secrets or backend.

- **HTTPS**: use it. Some browsers limit storage and audio on plain HTTP.
- **Caching**: files in `assets/` have a hash in their name and can be cached for a year. `index.html` and `models/` keep their names, so give them a short cache time or revalidation.
- **Compression**: turn on gzip or Brotli. The script drops from 944 kB to about 280 kB.
- **Saves** belong to the site's address. If the game moves to another address, players carry progress over with the save code in Settings.
