from flask import Flask, send_from_directory
from werkzeug.serving import is_running_from_reloader

from magic import configure

app = Flask(__name__, static_folder="assets")
if is_running_from_reloader():
    app.config["TEMPLATES_AUTO_RELOAD"] = True
configure(app)


@app.get("/")
@app.get("/index.html")
def index():
    return send_from_directory(app.root_path, "index.html")
