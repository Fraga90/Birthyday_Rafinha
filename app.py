from __future__ import annotations

import json
import os
import unicodedata
from functools import wraps
from datetime import datetime
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, redirect, render_template, request, session, url_for
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func


BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
GUESTS_FILE = DATA_DIR / "convidados.json"
CONFIRMATIONS_FILE = DATA_DIR / "confirmacoes.json"
LOCAL_DATABASE_FILE = DATA_DIR / "rsvp.db"

EVENT_INFO = {
    "slug": "aniversario-rafael-vidipo",
    "anfitriao": "Rafael",
    "tema": "Flamengo",
    "titulo": "Aniversario do Rafael",
    "subtitulo": "Confirmacao de presença",
    "mensagem": "Venha comemorar conosco e entrar em campo nessa festa cheia de alegria!",
    "data": "24/05/2026",
    "horario": "14h",
    "local": "Rua Carlos Oliveira 80, Abolição",
    "cep": "20755-080",
}


def normalize_text(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value.strip())
    no_accents = "".join(char for char in normalized if not unicodedata.combining(char))
    return " ".join(no_accents.lower().split())


def load_json_file(path: Path, default: Any):
    if not path.exists():
        return default

    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def get_database_uri() -> str:
    configured_uri = os.getenv("DATABASE_URL", "").strip()
    if not configured_uri:
        return f"sqlite:///{LOCAL_DATABASE_FILE}"

    if configured_uri.startswith("postgres://"):
        return configured_uri.replace("postgres://", "postgresql+psycopg://", 1)

    if configured_uri.startswith("postgresql://"):
        return configured_uri.replace("postgresql://", "postgresql+psycopg://", 1)

    return configured_uri


app = Flask(__name__)
app.config["SQLALCHEMY_DATABASE_URI"] = get_database_uri()
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "admin-admin-local-secret")

db = SQLAlchemy(app)


class Guest(db.Model):
    __tablename__ = "guests"

    id = db.Column(db.Integer, primary_key=True)
    nome = db.Column(db.String(160), nullable=False)
    nome_normalizado = db.Column(db.String(160), nullable=False, unique=True, index=True)
    criado_em = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    confirmation = db.relationship(
        "Confirmation",
        back_populates="guest",
        cascade="all, delete-orphan",
        uselist=False,
    )


class Confirmation(db.Model):
    __tablename__ = "confirmations"

    id = db.Column(db.Integer, primary_key=True)
    guest_id = db.Column(
        db.Integer,
        db.ForeignKey("guests.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    confirmado_em = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    guest = db.relationship("Guest", back_populates="confirmation")


def ensure_data_files() -> None:
    DATA_DIR.mkdir(exist_ok=True)

    if not GUESTS_FILE.exists():
        sample_guests = [
            {"nome": "Ana Souza"},
            {"nome": "Bruno Ferreira"},
            {"nome": "Camila Nogueira"},
            {"nome": "Carlos Henrique"},
        ]
        GUESTS_FILE.write_text(
            json.dumps(sample_guests, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    if not CONFIRMATIONS_FILE.exists():
        CONFIRMATIONS_FILE.write_text("[]", encoding="utf-8")


def migrate_json_data_if_needed() -> None:
    if db.session.query(func.count(Guest.id)).scalar() != 0:
        return

    guests_from_json = load_json_file(GUESTS_FILE, [])
    imported_guests: dict[str, Guest] = {}

    for entry in guests_from_json:
        nome = entry.strip() if isinstance(entry, str) else str(entry.get("nome", "")).strip()
        if len(nome) < 3:
            continue

        nome_normalizado = normalize_text(nome)
        if nome_normalizado in imported_guests:
            continue

        guest = Guest(nome=nome, nome_normalizado=nome_normalizado)
        db.session.add(guest)
        imported_guests[nome_normalizado] = guest

    db.session.flush()

    confirmations_from_json = load_json_file(CONFIRMATIONS_FILE, [])
    for entry in confirmations_from_json:
        nome = str(entry.get("nome", "")).strip()
        guest = imported_guests.get(normalize_text(nome))
        if not guest or guest.confirmation:
            continue

        raw_date = entry.get("confirmado_em")
        try:
            confirmed_at = datetime.fromisoformat(str(raw_date))
        except (TypeError, ValueError):
            confirmed_at = datetime.utcnow()

        db.session.add(Confirmation(guest=guest, confirmado_em=confirmed_at))

    db.session.commit()


def build_guest_overview() -> list[dict[str, Any]]:
    guests = Guest.query.order_by(Guest.nome_normalizado.asc()).all()
    overview = []

    for guest in guests:
        confirmation = guest.confirmation
        overview.append(
            {
                "nome": guest.nome,
                "confirmado": confirmation is not None,
                "confirmado_em": confirmation.confirmado_em.isoformat(timespec="seconds")
                if confirmation
                else None,
            }
        )

    return overview


def add_guests_in_bulk(raw_names: str) -> dict[str, Any]:
    existing_normalized = {
        row[0] for row in Guest.query.with_entities(Guest.nome_normalizado).all()
    }

    added = []
    ignored = []

    for line in raw_names.splitlines():
        cleaned_name = " ".join(line.strip().split())
        if len(cleaned_name) < 3:
            continue

        normalized_name = normalize_text(cleaned_name)
        if normalized_name in existing_normalized:
            ignored.append(cleaned_name)
            continue

        db.session.add(Guest(nome=cleaned_name, nome_normalizado=normalized_name))
        existing_normalized.add(normalized_name)
        added.append(cleaned_name)

    db.session.commit()

    total = db.session.query(func.count(Guest.id)).scalar() or 0
    return {
        "adicionados": added,
        "ignorados": ignored,
        "total": total,
    }


def remove_guest(name: str) -> dict[str, Any]:
    normalized_name = normalize_text(name)
    guest = Guest.query.filter_by(nome_normalizado=normalized_name).first()
    if not guest:
        return {"removido": False}

    had_confirmation = guest.confirmation is not None
    guest_name = guest.nome
    db.session.delete(guest)
    db.session.commit()

    return {
        "removido": True,
        "nome": guest_name,
        "confirmacao_removida": had_confirmation,
    }


def find_guest_by_name(name: str) -> Guest | None:
    return Guest.query.filter_by(nome_normalizado=normalize_text(name)).first()


def serialize_event_stats() -> dict[str, Any]:
    total_guests = db.session.query(func.count(Guest.id)).scalar() or 0
    total_confirmed = db.session.query(func.count(Confirmation.id)).scalar() or 0

    return {
        **EVENT_INFO,
        "total_convidados": total_guests,
        "confirmados": total_confirmed,
        "link_convite": f"/convite/{EVENT_INFO['slug']}",
    }


def is_admin_logged_in() -> bool:
    return bool(session.get("admin_logged_in"))


def admin_required(view_func):
    @wraps(view_func)
    def wrapped_view(*args, **kwargs):
        if not is_admin_logged_in():
            if request.path.startswith("/api/"):
                return (
                    jsonify(
                        {
                            "status": "nao_autorizado",
                            "mensagem": "Faca login para acessar a area administrativa.",
                        }
                    ),
                    401,
                )

            return redirect(url_for("login"))

        return view_func(*args, **kwargs)

    return wrapped_view


@app.route("/login", methods=["GET", "POST"])
def login():
    if is_admin_logged_in():
        return redirect(url_for("admin"))

    erro = None
    username = ""

    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "").strip()

        if username == "admin" and password == "admin":
            session["admin_logged_in"] = True
            return redirect(url_for("admin"))

        erro = "Usuario ou senha invalidos."

    return render_template("login.html", event=EVENT_INFO, erro=erro, username=username)


@app.get("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


@app.route("/")
@app.route("/admin")
@admin_required
def admin():
    return render_template(
        "index.html",
        event=EVENT_INFO,
        page={"mode": "admin"},
    )


@app.route("/convite/<slug>")
def invite(slug: str):
    if slug != EVENT_INFO["slug"]:
        return render_template("404.html", event=EVENT_INFO), 404

    return render_template(
        "index.html",
        event=EVENT_INFO,
        page={"mode": "invite"},
    )


@app.get("/api/evento")
def event_data():
    return jsonify(serialize_event_stats())


@app.get("/api/admin/dashboard")
@admin_required
def admin_dashboard():
    guest_overview = build_guest_overview()
    confirmed_guests = [guest for guest in guest_overview if guest["confirmado"]]
    pending_guests = [guest for guest in guest_overview if not guest["confirmado"]]

    return jsonify(
        {
            **serialize_event_stats(),
            "convidados": guest_overview,
            "confirmados": confirmed_guests,
            "pendentes": pending_guests,
            "total_confirmados": len(confirmed_guests),
            "database_mode": "postgresql"
            if app.config["SQLALCHEMY_DATABASE_URI"].startswith("postgresql+psycopg://")
            else "sqlite",
        }
    )


@app.post("/api/admin/convidados/lote")
@admin_required
def add_guests():
    payload = request.get_json(silent=True) or {}
    nomes = str(payload.get("nomes", "")).strip()

    if not nomes:
        return (
            jsonify(
                {
                    "status": "erro",
                    "mensagem": "Cole pelo menos um nome para cadastrar em massa.",
                }
            ),
            400,
        )

    result = add_guests_in_bulk(nomes)
    added_count = len(result["adicionados"])
    ignored_count = len(result["ignorados"])

    return jsonify(
        {
            "status": "ok",
            "mensagem": (
                f"{added_count} convidado(s) adicionado(s) com sucesso. "
                f"{ignored_count} nome(s) foram ignorados por ja existirem."
            ),
            **result,
        }
    )


@app.post("/api/admin/convidados/remover")
@admin_required
def delete_guest():
    payload = request.get_json(silent=True) or {}
    nome = str(payload.get("nome", "")).strip()

    if not nome:
        return (
            jsonify(
                {
                    "status": "erro",
                    "mensagem": "Informe o nome do convidado que deseja remover.",
                }
            ),
            400,
        )

    result = remove_guest(nome)
    if not result["removido"]:
        return (
            jsonify(
                {
                    "status": "erro",
                    "mensagem": "Convidado nao encontrado para remocao.",
                }
            ),
            404,
        )

    return jsonify(
        {
            "status": "ok",
            "mensagem": f"{result['nome']} foi removido da lista com sucesso.",
            **result,
        }
    )


@app.post("/api/confirmar")
def confirm_presence():
    payload = request.get_json(silent=True) or {}
    nome_digitado = str(payload.get("nome", "")).strip()

    if len(nome_digitado) < 3:
        return (
            jsonify(
                {
                    "status": "erro",
                    "mensagem": "Digite seu nome completo como aparece no convite.",
                }
            ),
            400,
        )

    guest = find_guest_by_name(nome_digitado)
    if not guest:
        return (
            jsonify(
                {
                    "status": "nao_encontrado",
                    "mensagem": (
                        "Nao encontramos esse nome na lista de convidados. "
                        "Confira a grafia ou fale com a organizacao."
                    ),
                }
            ),
            404,
        )

    if guest.confirmation:
        return jsonify(
            {
                "status": "ja_confirmado",
                "mensagem": f"{guest.nome}, sua presença ja foi confirmada.",
                "convidado": guest.nome,
                "confirmado_em": guest.confirmation.confirmado_em.isoformat(timespec="seconds"),
            }
        )

    confirmation = Confirmation(guest=guest, confirmado_em=datetime.utcnow())
    db.session.add(confirmation)
    db.session.commit()

    return jsonify(
        {
            "status": "confirmado",
            "mensagem": f"Presença confirmada com sucesso, {guest.nome}.",
            "convidado": guest.nome,
            "confirmado_em": confirmation.confirmado_em.isoformat(timespec="seconds"),
        }
    )


ensure_data_files()
with app.app_context():
    db.create_all()
    migrate_json_data_if_needed()


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", "5000")),
        debug=True,
    )
