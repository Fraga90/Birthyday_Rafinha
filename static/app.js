(function () {
    const h = React.createElement;
    const { useEffect, useMemo, useState } = React;

    function App() {
        const event = window.__EVENT__ || {};
        const page = window.__PAGE__ || { mode: "invite" };

        if (page.mode === "admin") {
            return h(AdminPage, { event: event });
        }

        return h(InvitePage, { event: event });
    }

    function InvitePage(props) {
        const event = props.event;
        const [nome, setNome] = useState("");
        const [status, setStatus] = useState("idle");
        const [mensagem, setMensagem] = useState("");
        const [confirmadoEm, setConfirmadoEm] = useState("");

        const feedbackClass = useMemo(function () {
            if (status === "confirmado") {
                return "feedback feedback-success";
            }

            if (status === "ja_confirmado") {
                return "feedback feedback-warning";
            }

            if (status === "erro" || status === "nao_encontrado") {
                return "feedback feedback-error";
            }

            return "feedback feedback-neutral";
        }, [status]);

        function handleSubmit(evento) {
            evento.preventDefault();
            setStatus("loading");
            setMensagem("Validando sua presença na lista...");
            setConfirmadoEm("");

            fetch("/api/confirmar", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ nome: nome }),
            })
                .then(function (response) {
                    return response.json().then(function (data) {
                        return { ok: response.ok, data: data };
                    });
                })
                .then(function (result) {
                    setStatus(result.data.status || (result.ok ? "confirmado" : "erro"));
                    setMensagem(result.data.mensagem || "Nao foi possivel concluir a confirmacao.");
                    setConfirmadoEm(result.data.confirmado_em || "");
                })
                .catch(function () {
                    setStatus("erro");
                    setMensagem("Ocorreu uma falha de conexao. Tente novamente em instantes.");
                });
        }

        return h(
            "main",
            { className: "page-shell invite-shell" },
            h(
                "section",
                { className: "invite-banner" },
                h("p", { className: "kicker" }, "Aniversário do Rafael"),
                h("h1", { className: "invite-title" }, "Confirme sua presença"),
                h("p", { className: "invite-copy" }, event.mensagem),
                h(
                    "div",
                    { className: "invite-details" },
                    h("span", { className: "pill" }, event.data || "Data a definir"),
                    h("span", { className: "pill" }, event.horario || "Horário a definir")
                ),
                h(
                    "div",
                    { className: "address-box" },
                    h("strong", null, "Endereço"),
                    h("span", null, formatarEndereco(event))
                )
            ),
            h(
                "section",
                { className: "invite-form-card" },
                h("h2", { className: "section-title" }, "Digite seu nome"),
                h(
                    "p",
                    { className: "section-copy" },
                    "Use o nome que esta na lista de convidados para confirmar sua presença."
                ),
                h(
                    "form",
                    { onSubmit: handleSubmit },
                    h(
                        "div",
                        { className: "field" },
                        h("label", { htmlFor: "nome" }, "Nome do convidado"),
                        h("input", {
                            id: "nome",
                            type: "text",
                            placeholder: "Ex.: Ana Souza",
                            value: nome,
                            onChange: function (evento) {
                                setNome(evento.target.value);
                            },
                            autoComplete: "name",
                        })
                    ),
                    h(
                        "button",
                        {
                            type: "submit",
                            className: "primary-button",
                            disabled: status === "loading",
                        },
                        status === "loading" ? "Confirmando..." : "Confirmar presença"
                    )
                ),
                mensagem
                    ? h(
                          "div",
                          { className: feedbackClass, role: "status", "aria-live": "polite" },
                          h(
                              "strong",
                              null,
                              status === "confirmado"
                                  ? "Presença confirmada"
                                  : status === "ja_confirmado"
                                    ? "Ja confirmado"
                                    : status === "loading"
                                      ? "Validando"
                                      : "Atencao"
                          ),
                          h("span", null, mensagem),
                          confirmadoEm
                              ? h("div", { className: "feedback-meta" }, "Registro: " + formatarData(confirmadoEm))
                              : null
                      )
                    : null
            )
        );
    }

    function AdminPage(props) {
        const event = props.event;
        const [dashboard, setDashboard] = useState({
            convidados: [],
            confirmados: [],
            pendentes: [],
            total_convidados: 0,
            total_confirmados: 0,
            link_convite: "/",
        });
        const [loading, setLoading] = useState(true);
        const [bulkNames, setBulkNames] = useState("");
        const [bulkStatus, setBulkStatus] = useState("idle");
        const [bulkMessage, setBulkMessage] = useState("");
        const [bulkResult, setBulkResult] = useState(null);
        const [removeMessage, setRemoveMessage] = useState("");
        const [removingGuest, setRemovingGuest] = useState("");

        function loadDashboard() {
            setLoading(true);
            fetch("/api/admin/dashboard")
                .then(function (response) {
                    return response.json();
                })
                .then(function (data) {
                    setDashboard(data);
                    setLoading(false);
                })
                .catch(function () {
                    setLoading(false);
                });
        }

        useEffect(function () {
            loadDashboard();
        }, []);

        function handleBulkSubmit(evento) {
            evento.preventDefault();
            setBulkStatus("loading");
            setBulkMessage("Adicionando convidados em massa...");
            setBulkResult(null);

            fetch("/api/admin/convidados/lote", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ nomes: bulkNames }),
            })
                .then(function (response) {
                    return response.json().then(function (data) {
                        return { ok: response.ok, data: data };
                    });
                })
                .then(function (result) {
                    setBulkStatus(result.ok ? "ok" : "erro");
                    setBulkMessage(result.data.mensagem || "Nao foi possivel salvar os convidados.");
                    setBulkResult(result.data);

                    if (result.ok) {
                        setBulkNames("");
                        loadDashboard();
                    }
                })
                .catch(function () {
                    setBulkStatus("erro");
                    setBulkMessage("Falha de conexao ao salvar convidados.");
                });
        }

        function handleRemoveGuest(nome) {
            setRemovingGuest(nome);
            setRemoveMessage("");

            fetch("/api/admin/convidados/remover", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ nome: nome }),
            })
                .then(function (response) {
                    return response.json().then(function (data) {
                        return { ok: response.ok, data: data };
                    });
                })
                .then(function (result) {
                    setRemovingGuest("");
                    setRemoveMessage(result.data.mensagem || "Nao foi possivel remover o convidado.");
                    if (result.ok) {
                        loadDashboard();
                    }
                })
                .catch(function () {
                    setRemovingGuest("");
                    setRemoveMessage("Falha de conexao ao remover convidado.");
                });
        }

        return h(
            "main",
            { className: "page-shell admin-shell" },
            h(
                "section",
                { className: "admin-header" },
                h(
                    "div",
                    { className: "hero-panel admin-hero-panel" },
                    h(
                        "div",
                        { className: "admin-topbar" },
                        h("p", { className: "kicker" }, "Painel do organizador"),
                        h(
                            "button",
                            {
                                type: "button",
                                className: "secondary-button",
                                onClick: function () {
                                    window.location.href = "/logout";
                                },
                            },
                            "Sair"
                        )
                    ),
                    h("h1", { className: "hero-title admin-title" }, event.titulo || "Painel do evento"),
                    h(
                        "p",
                        { className: "hero-copy" },
                        "Sua area agora fica separada da pagina publica. Aqui voce acompanha a lista, as confirmacoes e adiciona convidados em massa."
                    ),
                    h(
                        "div",
                        { className: "hero-grid" },
                        h(
                            "article",
                            { className: "stat-card" },
                            h("strong", null, String(dashboard.total_convidados).padStart(2, "0")),
                            h("span", null, "Total de convidados cadastrados.")
                        ),
                        h(
                            "article",
                            { className: "stat-card" },
                            h("strong", null, String(dashboard.total_confirmados).padStart(2, "0")),
                            h("span", null, "Presenças confirmadas.")
                        ),
                        h(
                            "article",
                            { className: "stat-card" },
                            h(
                                "strong",
                                null,
                                String(dashboard.total_convidados - dashboard.total_confirmados).padStart(2, "0")
                            ),
                            h("span", null, "Convidados pendentes.")
                        )
                    )
                )
            ),
            h(
                "section",
                { className: "admin-grid" },
                h(
                    "div",
                    { className: "rsvp-panel admin-panel" },
                    h("p", { className: "kicker" }, "Pagina publica"),
                    h("h2", { className: "section-title" }, "Convite dos convidados"),
                    h(
                        "p",
                        { className: "section-copy" },
                        "A pagina publica ficou reduzida a um banner com dados essenciais e o formulario de confirmacao."
                    ),
                    h("div", { className: "url-box" }, dashboard.link_convite),
                    h(
                        "div",
                        { className: "feedback feedback-neutral" },
                        h("strong", null, "Endereco da festa"),
                        h("span", null, formatarEndereco(event))
                    )
                ),
                h(
                    "div",
                    { className: "rsvp-panel admin-panel" },
                    h("p", { className: "kicker" }, "Cadastro em massa"),
                    h("h2", { className: "section-title" }, "Adicionar convidados"),
                    h(
                        "p",
                        { className: "section-copy" },
                        "Cole um nome por linha. Duplicados sao ignorados automaticamente."
                    ),
                    h(
                        "form",
                        { onSubmit: handleBulkSubmit },
                        h(
                            "div",
                            { className: "field" },
                            h("label", { htmlFor: "bulkNames" }, "Lista de convidados"),
                            h("textarea", {
                                id: "bulkNames",
                                className: "bulk-textarea",
                                placeholder: "Ana Souza\nBruno Ferreira\nCamila Nogueira",
                                value: bulkNames,
                                onChange: function (evento) {
                                    setBulkNames(evento.target.value);
                                },
                            })
                        ),
                        h(
                            "button",
                            {
                                type: "submit",
                                className: "primary-button",
                                disabled: bulkStatus === "loading",
                            },
                            bulkStatus === "loading" ? "Salvando..." : "Adicionar convidados"
                        )
                    ),
                    bulkMessage
                        ? h(
                              "div",
                              {
                                  className:
                                      bulkStatus === "ok"
                                          ? "feedback feedback-success"
                                          : bulkStatus === "loading"
                                            ? "feedback feedback-neutral"
                                            : "feedback feedback-error",
                              },
                              h("strong", null, bulkStatus === "ok" ? "Lista atualizada" : "Status"),
                              h("span", null, bulkMessage),
                              bulkResult && bulkResult.adicionados && bulkResult.adicionados.length
                                  ? h("div", { className: "mini-list" }, "Novos: " + bulkResult.adicionados.join(", "))
                                  : null
                          )
                        : null
                )
            ),
            removeMessage
                ? h(
                      "div",
                      {
                          className: "feedback " + (removeMessage.indexOf("sucesso") !== -1 ? "feedback-success" : "feedback-error"),
                      },
                      h("strong", null, "Remocao de convidado"),
                      h("span", null, removeMessage)
                  )
                : null,
            h(
                "section",
                { className: "admin-grid lower-grid" },
                h(
                    "div",
                    { className: "info-panel list-panel" },
                    h("h3", null, "Todos os convidados"),
                    h("p", null, loading ? "Carregando lista..." : "Lista completa com status de confirmacao."),
                    h(
                        "div",
                        { className: "guest-list" },
                        dashboard.convidados.map(function (guest) {
                            return h(
                                "article",
                                { key: guest.nome, className: "guest-row" },
                                h(
                                    "div",
                                    { className: "guest-main" },
                                    h("strong", null, guest.nome),
                                    h(
                                        "span",
                                        { className: "guest-meta" },
                                        guest.confirmado_em
                                            ? "Confirmado em " + formatarData(guest.confirmado_em)
                                            : "Aguardando confirmacao"
                                    )
                                ),
                                h(
                                    "div",
                                    { className: "guest-actions" },
                                    h(
                                        "span",
                                        {
                                            className: guest.confirmado ? "status-chip status-ok" : "status-chip status-pending",
                                        },
                                        guest.confirmado ? "Confirmado" : "Pendente"
                                    ),
                                    h(
                                        "button",
                                        {
                                            type: "button",
                                            className: "danger-button",
                                            disabled: removingGuest === guest.nome,
                                            onClick: function () {
                                                handleRemoveGuest(guest.nome);
                                            },
                                        },
                                        removingGuest === guest.nome ? "Removendo..." : "Remover"
                                    )
                                )
                            );
                        })
                    )
                ),
                h(
                    "div",
                    { className: "info-panel list-panel" },
                    h("h3", null, "Confirmados"),
                    h("p", null, "Quem ja respondeu sim ao convite."),
                    h(
                        "div",
                        { className: "guest-list compact-list" },
                        dashboard.confirmados.length
                            ? dashboard.confirmados.map(function (guest) {
                                  return h(
                                      "article",
                                      { key: guest.nome, className: "guest-row compact-row" },
                                      h("strong", null, guest.nome),
                                      h("span", { className: "guest-meta" }, formatarData(guest.confirmado_em))
                                  );
                              })
                            : h("p", { className: "empty-copy" }, "Nenhuma confirmacao ainda.")
                    )
                ),
                h(
                    "div",
                    { className: "info-panel list-panel" },
                    h("h3", null, "Pendentes"),
                    h("p", null, "Quem ainda não confirmou a presença."),
                    h(
                        "div",
                        { className: "guest-list compact-list" },
                        dashboard.pendentes.length
                            ? dashboard.pendentes.map(function (guest) {
                                  return h(
                                      "article",
                                      { key: guest.nome, className: "guest-row compact-row" },
                                      h("strong", null, guest.nome),
                                      h("span", { className: "guest-meta" }, "Sem confirmacao")
                                  );
                              })
                            : h("p", { className: "empty-copy" }, "Todo mundo confirmou.")
                    )
                )
            )
        );
    }

    function formatarData(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) {
            return value;
        }

        return new Intl.DateTimeFormat("pt-BR", {
            dateStyle: "short",
            timeStyle: "short",
        }).format(date);
    }

    function formatarEndereco(event) {
        if (event.cep) {
            return (event.local || "") + " - " + event.cep;
        }

        return event.local || "";
    }

    ReactDOM.createRoot(document.getElementById("root")).render(h(App));
})();
