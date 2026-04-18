# Site de confirmacao de presenca

Site de aniversario com tema Flamengo, backend em Python e interface em React com duas areas:

- pagina publica para os convidados confirmarem presenca;
- painel administrativo para acompanhar lista, confirmacoes, cadastro em massa e remocao de convidados.

## Banco de dados

O projeto agora usa banco de dados.

- Localmente: usa `SQLite` em `data/rsvp.db`.
- Em producao: use a variavel de ambiente `DATABASE_URL` apontando para um `PostgreSQL`.

Se existir conteudo em `data/convidados.json` e `data/confirmacoes.json`, o sistema importa esses dados automaticamente para o banco na primeira execucao.
Depois disso, o banco passa a ser a fonte principal dos dados.

## Estrutura

- `app.py`: servidor Flask, modelos do banco e APIs publica/administrativa.
- `templates/index.html`: pagina que carrega o app React.
- `static/app.js`: frontend em React.
- `static/styles.css`: identidade visual futebol + Flamengo, com ajustes para celular.
- `data/convidados.json`: fonte inicial para importacao de convidados.
- `data/confirmacoes.json`: fonte inicial para importacao de confirmacoes.
- `data/rsvp.db`: banco local SQLite criado automaticamente.

## Como rodar localmente

1. Ative o ambiente virtual:

```bash
source .venv/bin/activate
```

2. Instale as dependencias:

```bash
pip install -r requirements.txt
```

3. Inicie o servidor:

```bash
python3 app.py
```

4. Abra no navegador:

Painel administrativo:

```text
http://127.0.0.1:5000/admin
```

Pagina publica do convite:

```text
http://127.0.0.1:5000/convite/aniversario-rafael-vidipo
```

## Como usar PostgreSQL em producao

Defina a variavel `DATABASE_URL` antes de iniciar a aplicacao.

Exemplo:

```bash
export DATABASE_URL="postgresql://usuario:senha@host:5432/banco"
gunicorn app:app
```

O app converte automaticamente a URL para o driver `psycopg`.

## Cadastro em massa pelo painel

Na pagina `/admin`, existe um bloco para colar varios nomes, um por linha:

```text
Ana Souza
Bruno Ferreira
Camila Nogueira
```

Nomes repetidos sao ignorados automaticamente.

## Importante sobre os JSON

Depois que o `data/rsvp.db` ja existe, alterar os arquivos JSON nao muda automaticamente o que aparece no sistema.

Em uso normal:

- cadastre e remova convidados pelo painel `/admin`;
- use os JSON apenas como carga inicial ou backup manual.

## Observacoes de deploy

- O projeto esta pronto para continuar a publicacao em hospedagens como Render ou Railway.
- Para producao, prefira PostgreSQL em vez de depender de arquivo local.
- O comando sugerido para deploy WSGI e `gunicorn app:app`.

## Observacao sobre o React

O frontend usa React 18 carregado por CDN no navegador. Isso evita depender de um processo de build local e mantem o projeto simples para subir e editar.
