import os,pickle
from pathlib import Path
from functools import lru_cache
from concurrent.futures import ThreadPoolExecutor
import requests
from flask import Flask,render_template,request,jsonify
from dotenv import load_dotenv
from sklearn.metrics.pairwise import cosine_similarity
load_dotenv()
app=Flask(__name__)
BASE=Path(__file__).parent

def load(name):
    with (BASE/'models'/name).open('rb') as f: return pickle.load(f)
df=load('df.pkl').fillna(''); matrix=load('tfidf_matrix.pkl'); indices=load('indices.pkl')
assert len(df)==matrix.shape[0]
KEY=os.getenv('TMDB_API_KEY',''); TOKEN=os.getenv('TMDB_READ_TOKEN','')
@lru_cache(maxsize=4096)
def tmdb(title):
    if not (KEY or TOKEN): return {}
    try:
        r=requests.get('https://api.themoviedb.org/3/search/movie',params={'query':title,'include_adult':'false',**({'api_key':KEY} if KEY else {})},headers={'Authorization':f'Bearer {TOKEN}'} if TOKEN else {},timeout=5); r.raise_for_status()
        results=r.json().get('results',[])
        return next((m for m in results if m.get('title','').casefold()==title.casefold()),results[0] if results else {})
    except (requests.RequestException,ValueError): return {}
def movie(i):
    row=df.iloc[int(i)]; m=tmdb(str(row.title)); img='https://image.tmdb.org/t/p/'
    return dict(id=int(i),title=str(row.title),overview=m.get('overview') or str(row.overview),genres=str(row.genres),rating=m.get('vote_average') or row.vote_average or 0,poster=img+'w500'+m['poster_path'] if m.get('poster_path') else None,backdrop=img+'w1280'+m['backdrop_path'] if m.get('backdrop_path') else None,year=m.get('release_date','')[:4],tmdb_id=m.get('id'))
def movies(ids):
    with ThreadPoolExecutor(max_workers=8) as pool: return list(pool.map(movie,ids))
@app.get('/')
def home(): return render_template('index.html')
@app.get('/api/search')
def search():
    q=request.args.get('q','').strip()[:150]; matches=df.title.astype(str).str.contains(q,case=False,regex=False) if q else df.title.astype(str).eq('')
    return jsonify([{'id':int(i),'title':str(df.iloc[i].title),'genres':str(df.iloc[i].genres)} for i in matches.to_numpy().nonzero()[0][:12]])
@app.get('/api/discover')
def discover():
    genre=request.args.get('genre',''); data=df[df.genres.astype(str).str.contains(genre,case=False,regex=False)] if genre else df
    return jsonify(movies(data.sort_values('popularity',ascending=False).head(12).index.tolist()))
@app.get('/api/recommend/<int:i>')
def recommend(i):
    if i>=len(df): return jsonify(error='Movie not found'),404
    scores=cosine_similarity(matrix[i],matrix).ravel(); ranked=[int(j) for j in scores.argsort()[::-1] if j!=i][:12]
    return jsonify(movie=movie(i),recommendations=movies(ranked))
@app.get('/api/status')
def status(): return jsonify(tmdb_configured=bool(KEY or TOKEN),movies=len(df))
if __name__=='__main__': app.run(port=5000,debug=False)
