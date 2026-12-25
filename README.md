# CineMatch AI
Python Flask + responsive vanilla JS movie recommendation application. Use Python 3.11 or 3.12.

## Windows PowerShell setup
```
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```
Get your own TMDB API key or read access token at https://www.themoviedb.org/settings/api and paste it into .env (one credential is sufficient). Never commit .env.
```
.\.venv\Scripts\python.exe app.py
```
Open http://127.0.0.1:5000. If Python 3.12 is unavailable install it or use 3.11. Without a key the recommendation engine still works with text-only posters. TMDB matching uses title because the supplied dataset has no TMDB IDs or release years; remakes may match incorrectly. Popular movies use dataset popularity, not live trending. Watchlist is local to the browser. All four original model files are included; runtime uses the precomputed matrix and dataframe, and preserves the vectorizer and index for future development. Only load trusted pickle files. For public deployment use a production WSGI server and add rate limiting; review TMDB attribution and usage terms.
