import os,sqlite3,secrets,time,threading
from flask import Flask,send_from_directory,jsonify,request,session
from telebot import TeleBot,types
app=Flask(__name__);app.secret_key=os.environ.get('SECRET_KEY') or secrets.token_hex(32)
BASE_DIR=os.path.dirname(os.path.abspath(__file__));DB=os.environ.get('DATABASE_PATH',os.path.join(BASE_DIR,'players.db')); TOKEN=os.environ.get('CONFIRM_BOT_TOKEN','');BOTNAME=os.environ.get('CONFIRM_BOT_USERNAME','YourConfirmBot').lstrip('@');bot=TeleBot(TOKEN) if TOKEN else None
def conn(): return sqlite3.connect(DB,timeout=15)
def init():
 c=conn();c.execute('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,tg_id TEXT UNIQUE,username TEXT,best INTEGER DEFAULT 0)')
 c.execute('CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY,tg_id TEXT,created REAL,approved INTEGER DEFAULT 0)')
 # Migrate old table safely
 cols=[x[1] for x in c.execute('PRAGMA table_info(codes)')]
 if 'approved' not in cols:c.execute('ALTER TABLE codes ADD COLUMN approved INTEGER DEFAULT 0')
 c.commit();c.close()
init()
@app.route('/')
def home():return send_from_directory(BASE_DIR,'index.html')

# Serve frontend assets from the project root
@app.route('/style.css')
def stylesheet():return send_from_directory(BASE_DIR,'style.css',mimetype='text/css')

@app.route('/game.js')
def game_script():return send_from_directory(BASE_DIR,'game.js',mimetype='application/javascript')
@app.route('/api/login/start',methods=['POST'])
def login_start():
 code=secrets.token_urlsafe(8);c=conn();c.execute('INSERT INTO codes(code,tg_id,created,approved) VALUES(?,?,?,0)',(code,None,time.time()));c.commit();c.close()
 return jsonify(code=code,bot_url=f'https://t.me/{BOTNAME}?start={code}')
@app.route('/api/login/check/<code>')
def login_check(code):
 c=conn();row=c.execute('SELECT tg_id,approved FROM codes WHERE code=? AND created>?',(code,time.time()-600)).fetchone()
 if row and row[0] and row[1]:
  u=c.execute('SELECT id,username FROM users WHERE tg_id=?',(row[0],)).fetchone()
  if u:session['uid']=u[0];session['username']=u[1];c.close();return jsonify(ok=True,user=u[1])
 c.close();return jsonify(ok=False)
@app.route('/api/score',methods=['POST'])
def score():
 if not session.get('uid'):return jsonify(ok=False),401
 try:n=max(0,min(int((request.get_json(silent=True) or {}).get('score',0)),100))
 except (ValueError,TypeError):return jsonify(ok=False),400
 c=conn();c.execute('UPDATE users SET best=MAX(best,?) WHERE id=?',(n,session['uid']));c.commit();c.close();return jsonify(ok=True)
@app.route('/api/me')
def me():
 if not session.get('uid'):return jsonify(logged=False)
 c=conn();u=c.execute('SELECT username,best FROM users WHERE id=?',(session['uid'],)).fetchone();c.close()
 return jsonify(logged=bool(u),username=u[0] if u else '',best=u[1] if u else 0)
@app.route('/logout',methods=['POST'])
def logout():session.clear();return jsonify(ok=True)
if bot:
 @bot.message_handler(commands=['start'])
 def start_cmd(m):
  parts=m.text.split(maxsplit=1);code=parts[1].strip() if len(parts)>1 else ''
  c=conn();row=c.execute('SELECT code FROM codes WHERE code=? AND created>?',(code,time.time()-600)).fetchone()
  if not row:c.close();bot.send_message(m.chat.id,'Код недействителен или истёк. Запроси новый на сайте.');return
  tg=str(m.from_user.id);name=m.from_user.username or m.from_user.first_name or 'Player'
  c.execute('INSERT OR IGNORE INTO users(tg_id,username) VALUES(?,?)',(tg,name));c.execute('UPDATE users SET username=? WHERE tg_id=?',(name,tg));c.execute('UPDATE codes SET tg_id=? WHERE code=?',(tg,code));c.commit();c.close()
  kb=types.InlineKeyboardMarkup();kb.add(types.InlineKeyboardButton('✅ Подтвердить вход',callback_data='approve:'+code))
  bot.send_message(m.chat.id,'Подтверди вход в CBYT Dash:',reply_markup=kb)
 @bot.callback_query_handler(func=lambda q:q.data.startswith('approve:'))
 def approve(q):
  code=q.data.split(':',1)[1];c=conn();row=c.execute('SELECT tg_id FROM codes WHERE code=? AND created>?',(code,time.time()-600)).fetchone()
  if row and row[0]==str(q.from_user.id):c.execute('UPDATE codes SET approved=1 WHERE code=?',(code,));c.commit();ok=True
  else:ok=False
  c.close();bot.answer_callback_query(q.id,'Вход подтверждён!' if ok else 'Код устарел или не ваш.')
  if ok:bot.send_message(q.message.chat.id,'Готово! Вернись в игру — вход завершится автоматически.')
 threading.Thread(target=lambda:bot.infinity_polling(skip_pending=True),daemon=True).start()
if __name__=='__main__':app.run(host='0.0.0.0',port=int(os.environ.get('PORT',10000)))
