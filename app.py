# app.py
from flask import Flask, jsonify, request, render_template
from datetime import datetime, timedelta
import os

from models import db, Reminder

# Optional Twilio (only used if credentials provided)
TWILIO_ENABLED = False
try:
    from twilio.rest import Client
    TWILIO_ENABLED = True
except Exception:
    TWILIO_ENABLED = False

app = Flask(__name__, static_folder="static", template_folder="templates")
basedir = os.path.abspath(os.path.dirname(__file__))
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///" + os.path.join(basedir, "reminders.db")
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db.init_app(app)

# Create DB tables safely for Flask 2 & 3
def create_tables():
    with app.app_context():
        db.create_all()

create_tables()

@app.route("/")
def index():
    return render_template("index.html")

# Caregiver dashboard (simple)
@app.route("/caregiver")
def caregiver():
    return render_template("caregiver.html")

# List reminders
@app.route("/api/reminders", methods=["GET"])
def list_reminders():
    items = Reminder.query.order_by(Reminder.time).all()
    return jsonify([r.to_dict() for r in items])

# Create reminder
@app.route("/api/reminders", methods=["POST"])
def create_reminder():
    data = request.json or {}
    title = data.get("title", "Untitled")
    time = data.get("time")
    if not time:
        return jsonify({"error": "time required"}), 400
    r = Reminder(title=title, time=time)
    db.session.add(r)
    db.session.commit()
    return jsonify(r.to_dict()), 201

# Update reminder
@app.route("/api/reminders/<int:rid>", methods=["PUT"])
def update_reminder(rid):
    data = request.json or {}
    r = Reminder.query.get_or_404(rid)
    r.title = data.get("title", r.title)
    r.time = data.get("time", r.time)
    r.completed = data.get("completed", r.completed)
    db.session.commit()
    return jsonify(r.to_dict())

# Delete reminder
@app.route("/api/reminders/<int:rid>", methods=["DELETE"])
def delete_reminder(rid):
    r = Reminder.query.get_or_404(rid)
    db.session.delete(r)
    db.session.commit()
    return jsonify({"deleted": rid})

# Adaptive endpoint (snooze_count -> shift earlier)
@app.route("/api/reminders/adaptive", methods=["POST"])
def adaptive_adjust():
    data = request.json or {}
    rid = data.get("id")
    try:
        snooze_count = int(data.get("snooze_count", 0))
    except (ValueError, TypeError):
        snooze_count = 0
    r = Reminder.query.get(rid)
    if not r:
        return jsonify({"error": "not found"}), 404
    try:
        t = datetime.fromisoformat(r.time)
    except Exception:
        return jsonify({"error": "bad time format"}), 400
    delta = timedelta(minutes = -5 * min(snooze_count, 4))
    newt = t + delta
    r.time = newt.isoformat()
    db.session.commit()
    return jsonify(r.to_dict())

# SOS: if network_down True, simulate SMS fallback; if TWILIO env vars set, actually send SMS
@app.route("/api/sos", methods=["POST"])
def sos():
    data = request.json or {}
    network_down = data.get("network_down", False)
    contact = data.get("contact", "Primary Caregiver")
    # If Twilio credentials set, attempt to send SMS
    if TWILIO_ENABLED:
        sid = os.getenv("TWILIO_ACCOUNT_SID")
        token = os.getenv("TWILIO_AUTH_TOKEN")
        from_num = os.getenv("TWILIO_FROM")  # Twilio number
        to_num = os.getenv("CAREGIVER_PHONE")  # caregiver phone
        if sid and token and from_num and to_num:
            try:
                client = Client(sid, token)
                body = f"Eldermate SOS from user — network_down={network_down}"
                client.messages.create(body=body, from_=from_num, to=to_num)
                return jsonify({"status":"ok", "method":"twilio_sms", "contact": to_num})
            except Exception as e:
                # fallback to simulated behavior
                return jsonify({"status":"failed", "error": str(e), "method":"simulated"}), 500
    # No twilio configured -> simulated behavior
    if not network_down:
        return jsonify({"status": "ok", "method": "network", "contact": contact})
    else:
        return jsonify({"status": "ok", "method": "sms", "contact": contact})

# API for caregiver: last SOS (mock) and quick stats
@app.route("/api/caregiver/summary", methods=["GET"])
def caregiver_summary():
    reminders = Reminder.query.order_by(Reminder.time).all()
    data = {
        "reminder_count": len(reminders),
        "upcoming": [r.to_dict() for r in reminders[:10]]
    }
    return jsonify(data)

if __name__ == "__main__":
    # run on 5050 to avoid macOS services on port 5000
    app.run(debug=True, port=5050)
