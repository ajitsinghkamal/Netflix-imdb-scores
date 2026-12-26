# Netflix IMDb Scores

A personal Safari or Chrome extension that places IMDb ratings from OMDb on Netflix catalog cards and expanded previews. Movie ratings load automatically. Series show a star control; click it to fetch the rating and preserve API quota. Titles with no clear type are skipped. A fetched preview rating appears as an inline star and number in a pill beside Netflix's round controls. Click the score to verify the title on IMDb.

## Set up

1. Request a free [OMDb API key](https://www.omdbapi.com/apikey.aspx) and activate it using the email OMDb sends you.
2. Copy `config.example.js` to `config.local.js` if `config.local.js` is missing.
3. Open `config.local.js` and paste your key between the quotes: `globalThis.NETFLIX_OMDB_API_KEY = "YOUR_KEY_HERE";`.
4. Keep `config.local.js` private. Git ignores it, and the ZIP download contains a blank config file.

## Safari on Mac

1. Open **Safari > Settings > Advanced** and enable **Show features for web developers** if needed.
2. Open **Safari > Settings > Developer > Add Temporary Extension…** and select the edited `netflix-imdb-scores` folder.
3. Enable **Netflix IMDb Scores** under **Safari > Settings > Extensions** and allow access to Netflix and OMDb if prompted.
4. Open Netflix in Safari and browse the catalog. Badges appear as cards enter view and on expanded hover previews.

Safari removes temporary extensions after 24 hours or when you quit Safari.

## Chrome

Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the edited `netflix-imdb-scores` folder.

## Limits

- OMDb may not have an IMDb rating for a title, and its cached rating may differ from the current IMDb site.
- If Netflix does not show enough metadata to identify a title as a movie or series, the extension skips its lookup and badge.
- Matching uses the card title and any visible year. Localized titles and remakes can be ambiguous, so verify a badge before relying on it.
- The extension looks up only visible cards, caches results for 14 days, and caps lookups at 100 per page load.
- Netflix changes its page markup periodically; title-card selectors may need updates.
- In the preview control row, a **crossed star** means no score is available (or Netflix has not exposed a readable title). A **?** means the OMDb key is missing or invalid. Other lookup errors show **!**. Hover over the icon for details.
- OMDb content is licensed for personal, noncommercial use. This prototype is intended for your own browsing.
