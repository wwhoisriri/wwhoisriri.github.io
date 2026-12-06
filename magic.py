import base64
import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import Blueprint, abort, current_app, flash, redirect, render_template, request, session, url_for

magic = Blueprint("magic", __name__, url_prefix="/magic")


WALK_RULES = {"initialSpeed": 345, "acceleration": 22, "maxSpeed": 910, "distancePerPoint": 10}


def configure(app):
    directory = Path(app.instance_path)
    directory.mkdir(exist_ok=True, mode=0o700)
    database = directory / "patrick.sqlite"
    legacy_database = directory / "cat.sqlite"
    if legacy_database.exists() and not database.exists():
        try:
            legacy_database.rename(database)
        except FileNotFoundError:
            if not database.exists():
                raise
    app.config["PATRICK_DB"] = database
    with closing(sqlite3.connect(app.config["PATRICK_DB"])) as db, db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='cat'").fetchone():
            db.execute("ALTER TABLE cat RENAME TO patrick")
        db.execute("CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)")
        db.execute("INSERT OR IGNORE INTO settings VALUES ('session_key', ?)", (secrets.token_hex(32),))
        app.secret_key = db.execute("SELECT value FROM settings WHERE name='session_key'").fetchone()[0]
        db.execute("CREATE TABLE IF NOT EXISTS patrick (id INTEGER PRIMARY KEY, mood TEXT, changed REAL)")
        db.execute("""CREATE TABLE IF NOT EXISTS walk_runs (
            token TEXT PRIMARY KEY, player TEXT NOT NULL, started REAL NOT NULL, score INTEGER
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS walk_records (
            player TEXT PRIMARY KEY, name TEXT NOT NULL, best INTEGER NOT NULL
        )""")
        db.execute("INSERT OR IGNORE INTO settings VALUES ('ranking_version', '0')")
        db.execute("CREATE INDEX IF NOT EXISTS walk_ranking ON walk_records(best DESC, name, player)")
        db.execute("INSERT OR IGNORE INTO patrick VALUES (1, 'idle', 0)")
    app.config.update(
        YANDEX_CLIENT_ID=os.getenv("YANDEX_CLIENT_ID", "472d850758324363b7744cab521347bd"),
        YANDEX_CLIENT_SECRET=os.getenv("YANDEX_CLIENT_SECRET", ""),
        YANDEX_REDIRECT_URI=os.getenv("YANDEX_REDIRECT_URI", "http://127.0.0.1:5000/magic/callback"),
        SESSION_COOKIE_SAMESITE="Lax",
    )
    app.config["SESSION_COOKIE_SECURE"] = app.config["YANDEX_REDIRECT_URI"].startswith("https://")
    app.register_blueprint(magic)


def configured():
    return bool(current_app.config["YANDEX_CLIENT_ID"])


@magic.after_request
def private(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@magic.get("")
def room():
    if session.get("user") and not session.get("player"):
        session.clear()
    rows, version = [], None
    if session.get("player"):
        with closing(sqlite3.connect(current_app.config["PATRICK_DB"])) as db:
            db.execute("BEGIN")
            version = ranking_version(db)
            rows = leaderboard(db)
    return render_template("magic.html", configured=configured(), rows=rows,
                           ranking_version=version, walk_rules=WALK_RULES)


@magic.get("/login")
def login():
    if not configured():
        return redirect(url_for("magic.room"))
    verifier = secrets.token_urlsafe(48)
    state = secrets.token_urlsafe(32)
    session["oauth"] = [state, verifier, time.time()]
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    query = urlencode(dict(client_id=current_app.config["YANDEX_CLIENT_ID"],
                           redirect_uri=current_app.config["YANDEX_REDIRECT_URI"],
                           response_type="code", scope="login:info", state=state,
                           code_challenge_method="S256", code_challenge=challenge))
    return redirect("https://oauth.yandex.ru/authorize?" + query)


def read_json(req):
    with urlopen(req, timeout=8) as response:
        return json.load(response)


@magic.get("/callback")
def callback():
    flow = session.get("oauth")
    if (not configured() or not flow or time.time() - flow[2] > 600
            or request.args.get("state") != flow[0] or not request.args.get("code")):
        flash("Вход не завершён. Можно попробовать ещё раз.")
        return redirect(url_for("magic.room"))
    session.pop("oauth")
    config = current_app.config
    params = dict(grant_type="authorization_code", code=request.args["code"],
                  client_id=config["YANDEX_CLIENT_ID"], code_verifier=flow[1])
    if config["YANDEX_CLIENT_SECRET"]:
        params["client_secret"] = config["YANDEX_CLIENT_SECRET"]
    data = urlencode(params).encode()
    try:
        token = read_json(Request("https://oauth.yandex.ru/token", data=data))["access_token"]
        profile = read_json(Request("https://login.yandex.ru/info?format=json",
                                    headers={"Authorization": "OAuth " + token}))
        if not isinstance(profile, dict) or not profile.get("id") or profile.get("client_id") != config["YANDEX_CLIENT_ID"]:
            raise ValueError("Unexpected profile")
    except (OSError, ValueError, KeyError, TypeError):
        flash("Не удалось войти через Яндекс. Попробуй ещё раз.")
    else:
        session.clear()
        session["player"] = str(profile["id"])
        session["user"] = profile.get("first_name") or profile.get("display_name") or "Гость"
        session["csrf"] = secrets.token_urlsafe(32)
    return redirect(url_for("magic.room"))


def authorize_action(token):
    if not session.get("player"):
        abort(401)
    if not token or token != session.get("csrf"):
        abort(403)


@magic.post("/logout")
def logout():
    authorize_action(request.form.get("csrf"))
    session.clear()
    return redirect(url_for("magic.room"))


@magic.route("/patrick", methods=["GET", "POST"])
def patrick():
    if not session.get("player"):
        abort(401)
    run = None
    with closing(sqlite3.connect(current_app.config["PATRICK_DB"])) as db, db:
        if request.method == "POST":
            authorize_action(request.headers.get("X-CSRF-Token"))
            payload = request.get_json()
            if not isinstance(payload, dict):
                abort(400)
            mood = payload.get("mood")
            if mood == "walk":
                run = secrets.token_urlsafe(24)
                now = time.time()
                db.execute("DELETE FROM walk_runs WHERE started < ?", (now - 86400,))
                db.execute("INSERT INTO walk_runs VALUES (?, ?, ?, NULL)", (run, session["player"], now))
                mood = "idle"
            if mood not in ("feed", "sleep", "idle"):
                abort(400)
            db.execute("UPDATE patrick SET mood=?, changed=? WHERE id=1", (mood, time.time()))
        table = version = None
        if request.method == "GET":
            db.execute("BEGIN")
            version = ranking_version(db)
            if version != request.args.get("ranking"):
                table = render_template("walk_table.html", rows=leaderboard(db))
        mood, changed = db.execute("SELECT mood, changed FROM patrick WHERE id=1").fetchone()
    age = max(0, time.time() - changed)
    if mood != "sleep" and not (mood == "feed" and age < 6):
        mood = "idle"
    return {"mood": mood, "age": age, "run": run, "table": table,
            "ranking": version, "player": session["player"]}


def leaderboard(db):
    return db.execute("""SELECT name, best, player FROM walk_records
                         ORDER BY best DESC, name, player LIMIT 10""").fetchall()


def ranking_version(db):
    return db.execute("SELECT value FROM settings WHERE name='ranking_version'").fetchone()[0]


@magic.post("/walk/finish")
def finish_walk():
    authorize_action(request.headers.get("X-CSRF-Token"))
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    run, score = data.get("run"), data.get("score")
    if not isinstance(run, str) or type(score) is not int or score < 0:
        abort(400)
    with closing(sqlite3.connect(current_app.config["PATRICK_DB"])) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT started, score FROM walk_runs WHERE token=? AND player=?",
                         (run, session["player"])).fetchone()
        if row is None:
            abort(404)
        elapsed = max(0, time.time() - row[0]) + 0.1
        start, acceleration, top = (WALK_RULES[key] for key in ("initialSpeed", "acceleration", "maxSpeed"))
        accelerating = min(elapsed, (top - start) / acceleration)
        distance = (start + acceleration * accelerating / 2) * accelerating + top * (elapsed - accelerating)
        if score > int(distance / WALK_RULES["distancePerPoint"]) + 1:
            abort(400)
        if row[1] is None:
            db.execute("UPDATE walk_runs SET score=? WHERE token=?", (score, run))
            before = leaderboard(db)
            db.execute("""INSERT INTO walk_records VALUES (?, ?, ?)
                          ON CONFLICT(player) DO UPDATE SET name=excluded.name,
                          best=MAX(walk_records.best, excluded.best)""",
                       (session["player"], session["user"], score))
            rows = leaderboard(db)
            if rows != before:
                db.execute("UPDATE settings SET value=value+1 WHERE name='ranking_version'")
        elif row[1] != score:
            abort(409)
        else:
            rows = leaderboard(db)
        return render_template("walk_table.html", rows=rows), 200, {"X-Ranking-Version": ranking_version(db)}
