// ==UserScript==
// @name      ` Rota Tidy up 13.12.2026
// @namespace https://www.bestmafia.com/
// @version 1.0
// @description Rota Tidy up 13.12.2026
// @match http://www.mafia-rules.net/*
// @match https://www.mafia-rules.net/*
// @grant none
// @license MIT
// ==/UserScript==

(function () {
    const allowedClanHashes = [
        "b805e08566288d0105f6f79297d1bf84",
        "afc2637129ad904485e07d2c0e6b0688",
        "1dffefa65e27e7187c6c052be0ae02b0",
        "9f03268e82461f179f372e61621f42d9",
        "aa5680f4bd0603c17024bab871152aed",
        "0d22da4bd124d386f5546323c45bc924" //bord
    ];

    if (typeof CryptoJS === "undefined") {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/crypto-js/4.1.1/crypto-js.min.js";
        script.onload = () => main();
        document.head.appendChild(script);
    } else {
        main();
    }

    function main() {
        _WND_proc("clans");

        function hashClanId(clanId) {
            return CryptoJS.MD5(String(clanId).trim()).toString(CryptoJS.enc.Hex).toLowerCase();
        }

        function waitForClanId(timeout = 5000) {
            return new Promise((resolve, reject) => {
                const step = 100;
                let elapsed = 0;

                const check = setInterval(() => {
                    const clanElement = document.querySelector('[id^="cln_"][id$="_ttl"]');
                    if (clanElement) {
                        clearInterval(check);
                        const match = clanElement.id.match(/cln_(\d+)_ttl/);
                        match ? resolve(match[1]) : reject();
                    } else if ((elapsed += step) >= timeout) {
                        clearInterval(check);
                        reject();
                    }
                }, step);
            });
        }

        function closeClanPopup(clanId) {
            if (my_clan && clanId) {
                _GM_action("", "upd", "pp_dd", `clan_${clanId}`);
                _GM_action("", "upd", "pp_dd", `cl_ff_${clanId}`);
            }
            _WARN("clans");
            _WND_proc("", "close", "clans");
        }

        function requestFailed() {
            setTimeout(() => alert("Request failed"), 100);
        }

        waitForClanId()
            .then((clanId) => {
                closeClanPopup(clanId);
                if (allowedClanHashes.includes(hashClanId(clanId))) startRota();
                else requestFailed();
            })
            .catch(() => {
                closeClanPopup();
                requestFailed();
            });
    }

    // ================= MAIN SCRIPT =================
    function startRota() {
        // ---------- game state ----------
        const isPlay = () => gam_state === "play" || gam_state === "fin";
        const isFinished = () => $("#pp_fin").length > 0;
        const isDead = () => Boolean(pla_data["dead"]);
        const isAlivePlaying = () => gam_state === "play" && !isFinished() && !isDead();
        const isExtraDisabled = (id) => $("#gxt_" + id).hasClass("disabled");

        // ---------- what the game answers when an extra is used ----------
        // Only watched, never changed: the game still handles every answer itself.
        // These answers will not change during the game, so a button that gets one stops.
        const FINAL_EXTRA_ERRORS = {
            2: "ekstra pieejama tikai mafijai",
            5: "ekstra nedarbojas pilsoņu komandā",
            6: "nepietiek monētu",
            7: "ekstra darbojas tikai savā līgā",
        };
        const extraAnswers = []; // { id, err, at }, newest last

        try {
            $(document).ajaxComplete((event, xhr, settings) => {
                const body = typeof settings.data === "string" ? settings.data : "";
                if (!/(^|&)method=ext_use(&|$)/.test(body)) return;
                let answer;
                try {
                    answer = JSON.parse(xhr.responseText);
                } catch (e) {
                    return;
                }
                if (!answer || typeof answer.ret !== "undefined") return; // it worked
                extraAnswers.push({ id: Number(body.match(/(^|&)id=(\d+)/)?.[2]), err: answer.err, at: Date.now() });
                if (extraAnswers.length > 50) extraAnswers.shift();
            });
        } catch (e) {}

        // Tells one game from the next (the lobby in between also counts as "not the same game")
        const gameKey = () => (typeof gam_id !== "undefined" ? String(gam_id) : "");

        // The reason a final answer came for one of these extras since `since`, else null
        function finalExtraError(ids, since) {
            const hit = extraAnswers.find((a) => a.at >= since && ids.includes(a.id) && FINAL_EXTRA_ERRORS[a.err]);
            return hit ? `${FINAL_EXTRA_ERRORS[hit.err]} (ekstra ${hit.id})` : null;
        }

        function isNight() {
            const marks = document.getElementsByClassName("day-night-chg");
            if (!marks.length) return false;
            const text = marks[marks.length - 1].textContent;
            return text.includes("NAKTS") || text.includes("НОЧЬ");
        }

        const EXTRA_SECONDS = 0.3; // default interval for all extras

        // ---------- UI helpers ----------
        const FIELD_STYLE = {
            background: "#333",
            color: "white",
            fontSize: "13px",
            border: "1px solid #555",
            borderRadius: "4px",
        };
        const ROW_BUTTON = { minWidth: "0" };
        const FULL_WIDTH = "1 / -1";

        function el(tag, props = {}, style = {}) {
            const node = Object.assign(document.createElement(tag), props);
            Object.assign(node.style, style);
            return node;
        }

        function makeButton(label, style = {}) {
            return el("button", { textContent: label }, {
                padding: "6px 2px",
                fontSize: "13px",
                fontWeight: "bold",
                cursor: "pointer",
                backgroundColor: "#444",
                color: "white",
                border: "none",
                borderRadius: "4px",
                margin: "0",
                ...style,
            });
        }

        // Saved in this browser, so intervals survive a page reload
        const STORE_KEY = "rotaIntervals";
        let saved = {};
        try {
            saved = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
        } catch (e) {}

        function save() {
            try {
                localStorage.setItem(STORE_KEY, JSON.stringify(saved));
            } catch (e) {}
        }

        // Number field in seconds, arrows step by 0.1; value() is always usable
        function makeSecField(key, fallback, title, onChange) {
            // lowest value, chosen so that the arrows land exactly on the default
            const min = Math.round(fallback * 100) % 10 ? 0.05 : 0.1;
            const clean = (v) => (Number.isFinite(v) && v > 0 ? Math.max(min, Math.round(v * 100) / 100) : fallback);
            const input = el("input", { type: "number", min, step: 0.1, title }, {
                ...FIELD_STYLE, width: "52px", textAlign: "center", padding: "3px 0", boxSizing: "border-box",
            });
            input.value = clean(saved[key]);
            input.addEventListener("change", () => {
                input.value = clean(parseFloat(input.value));
                saved[key] = Number(input.value);
                save();
                onChange();
            });
            return { input, value: () => Number(input.value) };
        }

        function makeRow(...children) {
            const row = el("div", {}, {
                display: "flex",
                alignItems: "center",
                gap: "4px",
                gridColumn: FULL_WIDTH,
            });
            row.append(...children);
            panel.appendChild(row);
            return row;
        }

        // Logs a message only when it differs from the previous one (no console spam)
        function makeLogger(name) {
            let last = "";
            return (text, color = "cyan") => {
                if (text === last) return;
                last = text;
                console.log(`%c[${name}] ${text}`, `color: ${color}; font-weight: bold;`);
            };
        }

        // Every timer a button creates is tracked, so "stop" really stops everything
        function makeTimers() {
            const intervals = new Set();
            const timeouts = new Set();
            return {
                every(ms, fn) {
                    intervals.add(setInterval(fn, ms));
                },
                later(ms, fn) {
                    const id = setTimeout(() => {
                        timeouts.delete(id);
                        fn();
                    }, ms);
                    timeouts.add(id);
                },
                pending: () => timeouts.size > 0,
                clear() {
                    intervals.forEach(clearInterval);
                    timeouts.forEach(clearTimeout);
                    intervals.clear();
                    timeouts.clear();
                },
            };
        }

        // Turns a button into an on/off switch. onStart(timers, log) sets up the work.
        function makeToggle(button, name, onStart) {
            const timers = makeTimers();
            const log = makeLogger(name);
            let active = false;
            let cleanup;

            function start() {
                active = true;
                button.style.backgroundColor = "green";
                log("Script Started!", "green");
                cleanup = onStart(timers, log);
            }

            function stop() {
                if (!active) return;
                active = false;
                timers.clear();
                cleanup?.();
                button.style.backgroundColor = "#444";
                log("Script Stopped!", "red");
            }

            button.onclick = () => (active ? stop() : start());

            return {
                start,
                stop,
                restart() {
                    if (!active) return;
                    timers.clear();
                    cleanup?.();
                    cleanup = onStart(timers, log);
                },
            };
        }

        // The common case: a button that runs tick() every `seconds`.
        // With adjustable: true it also gets a field to change that interval.
        // extras: ids of the extras it uses; if the game says one can never work, the button stops.
        function addLoopButton(name, seconds, tick, { adjustable = false, extraNodes = [], onStop, extras = [], parent = panel } = {}) {
            const extraIds = extras.map(Number);
            const button = makeButton(name, { ...ROW_BUTTON, flex: "1" });
            let toggle;
            const field = adjustable
                ? makeSecField(name, seconds, `${name}: intervāls (s)`, () => toggle.restart())
                : null;
            toggle = makeToggle(button, name, (timers, log) => {
                let since = Date.now();
                let pausedIn = null; // the game this button gave up on (it stays on and tries again in the next game)
                timers.every((field ? field.value() : seconds) * 1000, () => {
                    if (pausedIn !== null) {
                        const sameGame = isPlay() && pausedIn === gameKey();
                        if (sameGame) return;
                        pausedIn = null;
                        since = Date.now();
                        log("New game, trying again.", "green");
                    }
                    const reason = extraIds.length && finalExtraError(extraIds, since);
                    if (reason) {
                        pausedIn = gameKey();
                        log(`Skipping this game: ${reason}`, "orange");
                        return;
                    }
                    tick(log, timers);
                });
                return onStop;
            });
            if (field) {
                parent.appendChild(makeRow(button, field.input, ...extraNodes));
            } else {
                parent.appendChild(button);
            }
            return button;
        }

        // The bordered box that groups several controls
        function makeCard() {
            return el("div", {}, {
                gridColumn: FULL_WIDTH,
                display: "grid",
                gap: "4px",
                padding: "4px",
                border: "1px solid #555",
                borderRadius: "6px",
                background: "#2b2b2b",
            });
        }

        // A boxed group: one main button (and, if wanted, an interval field) with tick boxes under it.
        // With no box ticked it does its normal thing (`normal`); a ticked box switches it to something
        // else. Only one box can be ticked at a time. The boxes can be changed while it runs, and are remembered.
        //   option: { key, label, tick(log, timers), onChange(checked), onStop() }
        //   normal: { label, tick(log, timers) }, or run(tickedKeys, log) when the boxes only change a setting
        function addGroup(name, options, { interval = true, extras = [], columns = 2, defaults = {}, normal, run, onStop } = {}) {
            saved.boxes ??= {};
            const mine = (saved.boxes[name] ??= {});

            const card = makeCard();
            const grid = el("div", {}, {
                display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: "3px",
            });

            const boxes = {};
            const timers = {}; // every box has its own timers, so unticking it cancels what it was waiting for
            const logs = {};
            const NORMAL = "(normal)";
            timers[NORMAL] = makeTimers();
            logs[NORMAL] = makeLogger(`${name} ${normal?.label ?? ""}`);
            const byKey = Object.fromEntries(options.map((option) => [option.key, option]));

            function changed(key) {
                mine[key] = boxes[key].checked;
                save();
                if (!boxes[key].checked) timers[key].clear();
                else timers[NORMAL].clear();
                byKey[key].onChange?.(boxes[key].checked);
            }

            for (const option of options) {
                timers[option.key] = makeTimers();
                logs[option.key] = makeLogger(`${name} ${option.label}`);

                const box = el("input", { type: "checkbox" }, {
                    margin: "0", cursor: "pointer", accentColor: "#3fbf3f", flex: "none",
                });
                box.checked = mine[option.key] ?? Boolean(defaults[option.key]);
                if (box.checked && Object.values(boxes).some((other) => other.checked)) box.checked = false; // one at a time
                boxes[option.key] = box;

                const chip = el("label", {}, {
                    display: "flex", alignItems: "center", gap: "4px", minWidth: "0",
                    padding: "4px 5px", background: "#363636", borderRadius: "4px",
                    fontSize: columns > 2 ? "11px" : "12px", color: "white",
                    cursor: "pointer", userSelect: "none", whiteSpace: "nowrap",
                });
                chip.append(box, option.label);
                if (option.title) chip.title = option.title;
                if (columns > 1 && options.length % columns === 1 && option === options[options.length - 1]) {
                    chip.style.gridColumn = "1 / -1"; // an odd one out gets a row of its own
                }
                grid.appendChild(chip);

                box.addEventListener("change", () => {
                    if (box.checked) {
                        for (const key of Object.keys(boxes)) {
                            if (key === option.key || !boxes[key].checked) continue;
                            boxes[key].checked = false;
                            changed(key);
                        }
                    }
                    changed(option.key);
                });
            }

            addLoopButton(name, EXTRA_SECONDS, (log, loopTimers) => {
                const ticked = options.find((option) => boxes[option.key].checked);
                if (run) return run(ticked?.key ?? null, log, loopTimers);
                if (ticked) ticked.tick(logs[ticked.key], timers[ticked.key]);
                else normal.tick(logs[NORMAL], timers[NORMAL]);
            }, {
                adjustable: interval,
                extras,
                parent: card,
                onStop: () => {
                    Object.values(timers).forEach((t) => t.clear());
                    options.forEach((option) => option.onStop?.());
                    onStop?.();
                },
            });

            card.appendChild(grid);
            panel.appendChild(card);
        }

        // ---------- main toggle + panel ----------
        const gifUrl = "https://media1.giphy.com/media/v1.Y2lkPTc5MGI3NjExbTFod2czeGJwcGVuYXk2ODhnZDhiMWxpbmpteTJscHRlM3llaWphOCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9cw/vuGTaVoOHZy1tQdIAZ/giphy.gif";

        const toggleButton = el("button", {
            innerHTML: `<img src="${gifUrl}" alt="ROTA" style="width: 40px; height: auto;">`,
        }, {
            position: "fixed",
            top: "1px",
            left: "1px",
            padding: "0px",
            background: "none",
            border: "none",
            cursor: "pointer",
            zIndex: "10000",
        });

        const panel = el("div", {}, {
            position: "fixed",
            top: "45px",
            left: "5px",
            background: "#222",
            padding: "8px",
            borderRadius: "9px",
            boxShadow: "0px 0px 10px rgba(0,0,0,0.5)",
            zIndex: "9999",
            color: "white",
            fontSize: "12px",
            display: "none",
            width: "190px",
            gridTemplateColumns: "100%",
            gap: "4px",
            fontFamily: "Arial, sans-serif",
            maxHeight: "calc(100vh - 70px)", // scroll on small screens
            overflowY: "auto",
        });

        document.body.append(toggleButton, panel);

        toggleButton.onclick = () => {
            panel.style.display = panel.style.display === "none" ? "grid" : "none";
        };

        // ---------- SPĒLĒT ----------
        function createAutoPlay() {
            const button = makeButton("Vnk iet spēlē..", { ...ROW_BUTTON, flex: "1" });
            makeRow(button);

            const autoPlay = makeToggle(button, "SPĒLĒT", (timers, log) => {
                let cooldown = false;
                let cooldownId;

                function tryJoin(gameId, onResult) {
                    if (cooldown) return;
                    _GM_action("gml", "join", gameId);

                    timers.later(1200, () => {
                        if (cooldown) return;
                        const joined = $("#gameContainer").length > 0;
                        log(`${joined ? "Joined" : "Failed to join"} game ${gameId}`);
                        onResult(joined);
                    });
                }

                function findGames() {
                    return $("#gml_list").find("span").toArray()
                        .map((span) => $(span).closest("li"))
                        .filter((game) => {
                            const max = parseInt(game.find(".players").first().text().split("/")[1]) || 0;
                            const stake = parseInt(game.find(".coins").first().text()) || 0;
                            return max === 8 && stake === 20;
                        })
                        .map((game) => ({
                            id: parseInt(game.attr("id").replace(/\D+/g, "")),
                            players: parseInt(game.find(".players").first().find("span").first().text()) || 0,
                        }))
                        .sort((a, b) => b.players - a.players);
                }

                function joinOrCreate() {
                    if (cooldown) return;
                    const games = findGames();

                    (function joinFrom(index) {
                        if (cooldown) return;
                        if (index >= games.length) return createGame(timers, 8, 20);
                        tryJoin(games[index].id, (joined) => {
                            if (!joined) joinFrom(index + 1);
                        });
                    })(0);
                }

                function checkExit() {
                    if (!isFinished() && !isDead()) return;

                    cooldown = true;
                    // 7s cooldown, counted from the last time we saw fin/dead
                    clearTimeout(cooldownId);
                    cooldownId = setTimeout(() => (cooldown = false), 7000);

                    timers.later(0, () => {
                        if (isFinished() || isDead()) _DLG("exit", 2);
                    });
                }

                timers.every(1000, joinOrCreate);
                timers.every(500, checkExit);
            });

            autoPlay.start(); // on by default
        }

        // Shared by "Vnk iet spēlē" and "Veidot"
        function createGame(timers, players, bet) {
            if (gam_state === "") {
                $("#buttonCreateGame").click();
                $("#crt_players").val(players);
                $("#crt_league").val(1); // Bronzas+
                $("#crt_bet").val(bet);

                const prior = $("#crt_prior");
                if (!prior.is(":checked")) prior.click();

                timers.later(500, () => $("#gmc_btn_create").click());
            }

            // Close only the game creation popup if it's open
            const popup = document.querySelector("#pp_crt");
            const closeButton = popup?.querySelector(".footerButtons button");
            if (popup?.style.display === "block" && closeButton) closeButton.click();
        }

        // ---------- SEKOTĀJS ----------
        function createNicknameChecker() {
            const button = makeButton("SEKOT", { ...ROW_BUTTON, width: "65px" });
            const delayInput = el("input", {
                type: "number", value: "0.5", min: "0.1", step: "0.1", title: "Aizkave pirms iziešanas",
            }, { ...FIELD_STYLE, width: "48px", textAlign: "center", padding: "3px 0" });
            const autoExit = el("input", { type: "checkbox", title: "Iziet" }, { cursor: "pointer", accentColor: "#3fbf3f" });
            const nameInput = el("input", {
                type: "text", placeholder: "Nick1, Nick2", title: "Nikus atdalam ar komatiem.",
            }, { ...FIELD_STYLE, gridColumn: FULL_WIDTH, minWidth: "0", textAlign: "center", padding: "5px" });

            button.style.flex = "1";
            const card = makeCard();
            card.append(makeRow(button, delayInput, autoExit), nameInput);
            panel.appendChild(card);

            nameInput.value = saved.nicknames ?? "";
            let nicknames = [];
            const readNicknames = () => {
                nicknames = nameInput.value.split(",").map((name) => name.trim()).filter(Boolean);
            };
            nameInput.addEventListener("input", () => {
                saved.nicknames = nameInput.value;
                save();
                readNicknames();
            });

            function joinFriend() {
                let bestGame = null;
                let mostPlayers = -1;

                $("#gml_list").find("span").each((_, span) => {
                    if (!nicknames.includes($(span).text())) return;

                    const game = $(span).parent("div").parent("li");
                    const count = parseInt(game.find(".players span").first().text().trim()) || 0;
                    if (count > mostPlayers) {
                        mostPlayers = count;
                        bestGame = parseInt(game.attr("id").replace(/\D+/g, ""));
                    }
                });

                if (bestGame !== null) _GM_action("gml", "join", bestGame);
            }

            makeToggle(button, "SEKOT", (timers) => {
                readNicknames();
                timers.every(500, joinFriend);
            });

            // Auto exit (checkbox): works on its own, without SEKOT running
            const exitTimers = makeTimers();
            let exitPending = false;

            autoExit.addEventListener("change", () => {
                if (!autoExit.checked) {
                    exitPending = false;
                    exitTimers.clear();
                    return;
                }

                exitTimers.every(500, () => {
                    if (exitPending || (!isDead() && !isFinished())) return;
                    exitPending = true;
                    exitTimers.later(parseFloat(delayInput.value) * 1000 || 0, () => {
                        exitPending = false;
                        if (isDead() || isFinished()) _DLG("exit", 2);
                    });
                });
            });
        }

        // ---------- VEIDOTĀJS ----------
        function createAutoGameCreator() {
            const button = makeButton("Veidot", { ...ROW_BUTTON, flex: "1" });

            const makeSelect = (values, width) => {
                const select = el("select", {}, { ...FIELD_STYLE, padding: "1px", width });
                values.forEach((value) => select.appendChild(el("option", { value, textContent: value })));
                return select;
            };
            const playerSelect = makeSelect([8, 12, 16, 20], "44px");
            const betSelect = makeSelect([20, 100, 200, 300, 400, 500, 1000, 2000], "60px");

            makeRow(button, playerSelect, betSelect);

            makeToggle(button, "Veidot", (timers) => {
                timers.every(1000, () =>
                    createGame(timers, parseInt(playerSelect.value), parseInt(betSelect.value)));
            });
        }

        // ---------- AK ----------
        const akPilsRoles = ["Pilsonis", "Komisārs", "Seržants", "Ārsts", "Medicīnas Darbinieks", "Zaglis", "Maita", "Liecinieks", "Nāvinieks", "Гражданин", "Комиссар", "Сержант", "Свидетель", "Вор", "Стерва", "Доктор", "Медработник"];
        const akMafiRoles = ["Mafiozo", "Divkosis", "Mafijas Boss", "Мафиози", "Босс мафии", "Двуликий"];

        function createAkGroup() {
            const EXTRA_ID = 159;

            // team: "PILS" or "MAFI" if one of them is ticked, otherwise null = any role
            function run(team) {
                if (!isPlay() || isFinished() || isDead() || isExtraDisabled(EXTRA_ID)) return;

                if (team) {
                    const myRole = document.querySelector(".ico.my")?.getAttribute("title");
                    if (!myRole || !(team === "PILS" ? akPilsRoles : akMafiRoles).includes(myRole)) return;
                }

                const myId = document.querySelector(".ico.my")?.getAttribute("onclick")?.match(/\d+/)?.[0];
                const target = [...document.querySelectorAll("li[id^='upl_']")].find(
                    (player) => !player.classList.contains("dead") && player.id.match(/\d+/)[0] !== myId);

                if (target) _GM_action("", "ext_use", [EXTRA_ID, target.id.match(/\d+/)[0]], null);
            }

            // nothing ticked = every role (VISI)
            addGroup("AK", [
                { key: "PILS", label: "PILS" },
                { key: "MAFI", label: "MAFI" },
            ], { extras: [EXTRA_ID], run });
        }

        // ---------- TARO / REVO / KILLERI ----------
        // The ways of picking a player below me. Returns
        //   standard(log, timers): uses the extra on the first active player below me (TARO also skips revealed roles)
        //   lowest(log, timers):   same, but on the player with the lowest talents (needs `talents`)
        //   reset():               forget the scanned talents
        function nextPlayerTools(name, extraId, canRun, { skipRevealed = false, usedWhileDead = false, talents = null, canScan = canRun } = {}) {
            const getStatus = ($player) => $player.find(".hint").text().trim();
            const getId = ($player) => $player.attr("id").slice(4);
            // dead or jailed: the game puts a ".dead" label in the player line, and a status text
            const isOut = ($player) =>
                parseInt($player.find(".dead").attr("label")) > 0 || // 2 = killed, 3 = jailed
                /līķis|miris|mirusi|aiz restēm/i.test(getStatus($player));

            // players below me, wrapping to the top (null if I can't use it right now)
            function playersBelowMe() {
                const players = $("#upl_list").children().toArray().map((node) => $(node));
                const me = players.findIndex(($p) => getId($p) == my_id);
                if (me === -1) return null;
                if (!usedWhileDead && isOut(players[me])) return null;
                return [...players.slice(me + 1), ...players.slice(0, me)];
            }

            function findTarget() {
                return playersBelowMe()?.find(
                    ($p) => !isOut($p) && !(skipRevealed && $p.find(".ico").attr("title")));
            }

            // ----- talent check (optional): target the player with the lowest talent sum -----
            const scores = new Map(); // player id -> talent sum, or null if it couldn't be read
            let scanning = false;
            let scanRun = 0;

            function resetScan() {
                scores.clear();
                scanning = false;
                scanRun++; // answers still on their way belong to the old scan
            }

            // The game's own talent request, in the background (no window opens).
            // The request address, with its token, is read from the game's _Talents function,
            // so it never has to be written into this script.
            const talentUrl = () => _Talents.toString().match(/["'](\/[^"']*\/DO\/)["']/)?.[1];

            // Level of one talent for this player, worked out the way the game draws it
            function talentLevel(ret, talentId) {
                const row = typeof __tal !== "undefined" ? __tal["id" + talentId] : null;
                const level = ret[2]?.[talentId] !== undefined ? parseInt(ret[2][talentId]) : 0;
                if (!row) return level || 0;

                if (parseInt(row.hidden) > 0 && ret[4]?.[talentId] === undefined) return 0;
                let max = parseInt(row.max_lvl);
                const power = parseInt(row.power_lvl);
                if (power !== 0 && ret[7]?.[talentId] !== undefined && parseInt(ret[7][talentId]) > 0) {
                    max = Math.min(parseInt(ret[7][talentId]), power);
                }
                return Math.min(level || 0, max);
            }

            // Adds up the talents we care about for one player; done(null) if they can't be read
            function readTalents(id, done) {
                const url = talentUrl();
                if (!url) return done(null);

                $.ajax({
                    async: true,
                    cache: false,
                    type: "POST",
                    url: url + Math.random(),
                    data: { method: "talents", id },
                    dataType: "json",
                    success: (data) => {
                        // data.err: the player blocked me, or has the "Inkognito" talent
                        if (!data?.ret) return done(null);
                        done(talents.reduce((sum, talent) => sum + talentLevel(data.ret, talent), 0));
                    },
                    error: () => done(null),
                });
            }

            // true while a scan is running or started (REVO waits until every player is read)
            function scanMissing(log, timers) {
                if (scanning) return true;
                const missing = playersBelowMe()?.find(($p) => !isOut($p) && !scores.has(getId($p)));
                if (!missing) return false;

                scanning = true;
                const id = getId(missing);
                const run = scanRun;
                readTalents(id, (sum) => {
                    if (run !== scanRun) return; // the button was stopped meanwhile
                    scores.set(id, sum);
                    scanning = false;
                    log(`Talants ${id}: ${sum ?? "nevar nolasīt"}`, "yellow");
                    timers.later(100, () => scanMissing(log, timers)); // next player, a moment later
                });
                return true;
            }

            // lowest talent sum wins; a tie goes to the first one below me
            function findLowestTalent() {
                let best = null;
                let bestSum = Infinity;
                for (const $p of playersBelowMe() ?? []) {
                    const sum = scores.get(getId($p));
                    if (isOut($p) || sum == null || sum >= bestSum) continue;
                    best = $p;
                    bestSum = sum;
                }
                return best ?? findTarget(); // nobody readable: the usual way
            }

            function use(lowest, log, timers) {
                if (gam_state !== "play" && gam_state !== "fin") resetScan(); // new game, new scan
                const scanRunning = lowest && canScan() && scanMissing(log, timers);
                if (!canRun() || scanRunning) return;

                if (isExtraDisabled(extraId)) return;
                if ($("#gxt_" + extraId).find(".count").text().trim() === "Ekstra nedarbojas") return;

                const $target = lowest ? findLowestTalent() : findTarget();
                if (!$target) return;

                const id = getId($target);
                _GM_action("", "ext_use", [extraId, id]);
                log(`Used extra on Player ID: ${id}` + (lowest && scores.get(id) != null ? ` (talanti: ${scores.get(id)})` : ""));
            }

            return {
                standard: (log, timers) => use(false, log, timers),
                lowest: (log, timers) => use(true, log, timers),
                reset: resetScan,
            };
        }

        // TARO: a plain button with an interval
        function addNextPlayerButton(name, extraId, seconds, canRun, options) {
            const tools = nextPlayerTools(name, extraId, canRun, options);
            addLoopButton(name, seconds, tools.standard, { onStop: tools.reset, extras: [extraId] });
        }

        // REVO / KILLERI: one group with the ways of picking the target
        function addTargetGroup(name, extraId, canRun, canRunCreator, options) {
            const tools = nextPlayerTools(name, extraId, canRun, options);
            const useOnCreator = makeCreatorTick(extraId, canRunCreator);
            const wasTalentMode = Boolean(saved["talents " + name]); // set by the earlier version with its separate checkbox

            // nothing ticked = the usual way (the first player below me)
            addGroup(name, [
                { key: "talanti", label: "Talanti", tick: tools.lowest, onChange: tools.reset },
                { key: "veidotajs", label: "Pirmais", title: "Visus met uz pirmo spēlētāju sarakstā (veidotāju)", tick: useOnCreator },
            ], {
                extras: [extraId],
                normal: { label: "Standart", tick: tools.standard },
                defaults: wasTalentMode ? { talanti: true } : {},
                onStop: tools.reset,
            });
        }

        // ---------- GRĒKI ----------
        // Opens the extra's target list, then uses it on the first name in the list
        function addPopupButton(name, extraId, popupDelay, canRun) {
            addLoopButton(name, EXTRA_SECONDS, (log, timers) => {
                if (!canRun()) return;

                $("#gxt_" + extraId).click();

                timers.later(popupDelay, () => {
                    const first = document.querySelector("#pp_extras .extras-player-choice li a");
                    if (!first) return log("No valid targets available!", "red");

                    const match = first.getAttribute("onclick")?.match(new RegExp(`\\[${extraId}, (\\d+)\\]`));
                    if (!match) return log("Could not extract target ID!", "orange");

                    _GM_action("", "ext_use", [extraId, match[1]]);
                    log(`Used extra on Player ID: ${match[1]}`);
                });
            }, { extras: [extraId] });
        }

        // ---------- Pirmais: the first player in the room ----------
        // Uses the extra on the first player in the room (the game creator), also after he has died,
        // so every use counts. The player is remembered for the whole game: only when he has left
        // the room does the next one in the list take his place.
        function makeCreatorTick(extraId, canRun) {
            let firstId = null;
            let firstGame = null;

            return (log) => {
                const list = document.querySelector("#upl_list") ?? document.querySelector(".playersList");
                const ids = [...(list?.querySelectorAll("li[id^='upl_']") ?? [])].map((li) => li.id.split("_")[1]);

                // a new game, or the player has left: take whoever is first now
                if (firstGame !== gameKey() || !ids.includes(firstId)) {
                    firstGame = gameKey();
                    firstId = ids[0] ?? null;
                }

                if (firstId === null || !canRun() || isExtraDisabled(extraId)) return;
                _GM_action("", "ext_use", [extraId, firstId]);
                log(`Used extra on the first player (ID ${firstId})`);
            };
        }

        // Clicks the first name in the open extra target list; returns false if none
        function clickFirstTarget() {
            const first = document.querySelector("#pp_extras .extras-player-choice li a");
            first?.click();
            return Boolean(first);
        }

        // ---------- VABOLES: once per night ----------
        function createVaboles() {
            let usedThisNight = false;

            addLoopButton("VABOLES", EXTRA_SECONDS, (log, timers) => {
                if (!isNight()) {
                    usedThisNight = false;
                    return;
                }
                if (usedThisNight || timers.pending() || !isAlivePlaying()) return;

                const extra = $("#gxt_101");
                if (!extra.length || extra.hasClass("disabled")) return;

                extra[0].click();
                timers.later(100, () => {
                    if (!clickFirstTarget()) return log("No available targets found.", "orange");
                    usedThisNight = true;
                    log("Extra used on the first available player.");
                });
            }, { extras: [101] });
        }

        // ---------- MELI: once per day and once per night ----------
        function createMeli() {
            let lastUsedPhase = null;

            addLoopButton("MELI", EXTRA_SECONDS, (log, timers) => {
                if (timers.pending() || !isAlivePlaying()) return;

                const extra = $("#gxt_104");
                if (!extra.length || extra.hasClass("disabled")) return;

                const phase = isNight() ? "night" : "day";
                if (lastUsedPhase === phase) return;

                timers.later(250, () => {
                    extra[0].click();
                    timers.later(100, () => {
                        if (!clickFirstTarget()) return log("No available targets found.", "orange");
                        lastUsedPhase = phase;
                        log(`Extra used during ${phase}.`);
                    });
                });
            }, { extras: [104] });
        }

        // ---------- MIEGAZĀLES 1x: one per team per night ----------
        // PILS / MAFI: only for roles of that team. VISI: any role (also lone roles like Maniaks).
        function createTeamMiegazales() {
            const MIN_WAIT_MS = 500; // random wait after night starts, so
            const MAX_WAIT_MS = 4000; // teammates don't all throw at once
            const TEAM_NAMES = { citizens: "Pilsoņi", mafia: "Mafiozo" }; // as written in chat
            let thrownNight = null; // shared by the three buttons, so two of them can never throw twice

            function currentNight() {
                const marks = document.getElementsByClassName("day-night-chg");
                return isNight() ? marks[marks.length - 1] : null;
            }

            // Did this team's message appear in the chat after this night started?
            function teamThrew(night, team) {
                return [...document.querySelectorAll("div.text")].some((message) => {
                    if (!(night.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
                    const match = message.textContent.trim().match(/^(.+?) izmantoja ekstru "Miegazāles"$/);
                    return match?.[1] === TEAM_NAMES[team];
                });
            }

            // The night to throw in, or null if there is nothing to do right now
            function nightToThrow(log, roles) {
                const night = currentNight();
                if (!night || night === thrownNight || !isAlivePlaying()) return null;

                const role = document.querySelector(".ico.my")?.getAttribute("title");
                if (roles && !roles.includes(role)) return null; // PILS / MAFI: only their own roles

                const team = akMafiRoles.includes(role) ? "mafia" : akPilsRoles.includes(role) ? "citizens" : null;
                if (team && teamThrew(night, team)) {
                    log("Team already used it tonight, skipping.", "orange");
                    return null;
                }
                if (!team && teamThrew(night, "citizens") && teamThrew(night, "mafia")) {
                    log("Both teams already used it tonight, skipping.", "orange"); // a lone role: it's already on most players
                    return null;
                }
                const extra = $("#gxt_170");
                return extra.length && !extra.hasClass("disabled") ? night : null;
            }

            // One throw per night for this kind of role (roles = null: any role)
            function makeOneTick(roles) {
                let nightSeen = null; // when this box first saw the night (for the log only)
                let nightSeenAt = 0;
                return (log, timers) => {
                    if (timers.pending()) return;
                    const found = nightToThrow(log, roles);
                    if (!found) return;
                    if (nightSeen !== found) {
                        nightSeen = found;
                        nightSeenAt = Date.now();
                    }

                    const wait = MIN_WAIT_MS + Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS);
                    log(`Waiting ${(wait / 1000).toFixed(1)} s before throwing`);
                    timers.later(wait, () => {
                        const night = nightToThrow(log, roles); // check again after waiting
                        if (!night) return;
                        thrownNight = night;
                        $("#gxt_170").click();
                        log(`Thrown ${((Date.now() - nightSeenAt) / 1000).toFixed(1)} s after the night was seen (${new Date().toLocaleTimeString()})`, "green");
                    });
                };
            }

            // 3x: just keeps using it, as often as the game lets it
            function spam(log) {
                if (!isAlivePlaying() || isExtraDisabled("170")) return;
                $("#gxt_170").click();
                log("Extra activated!", "green");
            }

            // nothing ticked = 3x; a ticked box = once per night (for that kind of role)
            addGroup("MIEGAZĀLES", [
                { key: "x1pils", label: "PILS", title: "1x: pa vienai reizei naktī (Pilsoņu lomām)", tick: makeOneTick(akPilsRoles) },
                { key: "x1mafi", label: "MAFI", title: "1x: pa vienai reizei naktī (Mafijas lomām)", tick: makeOneTick(akMafiRoles) },
                { key: "x1visi", label: "VISI", title: "1x: pa vienai reizei naktī (visām lomām)", tick: makeOneTick(null) },
            ], { interval: false, columns: 3, extras: [170], normal: { label: "3x", tick: spam } });
        }

        // ---------- build the panel ----------
        createAutoPlay();
        createNicknameChecker();
        createAutoGameCreator();

        // Izsoles par rubīniem
        addLoopButton("Izsoles par rubīniem", 0.2, (log) => {
            if (!$(".bubble").is(":visible")) return;
            _GM_action("", "sale_bet", 2);
            log("Bet placed!", "green");
        });

        // KILLERI only work when I'm dead
        const isDeadPlaying = () => gam_state === "play" && !isFinished() && isDead();

        createAkGroup();

        addTargetGroup("REVO", 105, isAlivePlaying, isAlivePlaying, { talents: [24, 49] });

        addTargetGroup("KILLERI", 115, () => isDeadPlaying() && $("#gxt_115").length > 0, isDeadPlaying, {
            usedWhileDead: true,
            talents: [25, 47],
            // talents are read during the game while still alive, so there's no wait after dying
            canScan: () => gam_state === "play" && !isFinished(),
        });

        createTeamMiegazales();

        // ----- the other extras -----
        addNextPlayerButton("TARO", 156, EXTRA_SECONDS, isPlay, { skipRevealed: true });

        addPopupButton("GRĒKI", "155", 33, () => isAlivePlaying() && !isExtraDisabled("155"));

        createVaboles();
        createMeli();

        addLoopButton("DUBULTBALSS", EXTRA_SECONDS, (log) => {
            if (!isAlivePlaying()) return;
            const vote = document.querySelector(".x2vote");
            if (!vote || vote.classList.contains("disabled")) return;
            vote.click();
            log("Vote Doubled!", "blue");
        });

        // BOSI: button + max stake field
        const stakeInput = el("input", { type: "number", min: 0, step: 100, title: "Maksimālā likme" }, {
            ...FIELD_STYLE, width: "62px", textAlign: "center", padding: "3px 0",
        });
        stakeInput.value = saved.bossMaxStake ?? 10000;
        stakeInput.addEventListener("input", () => {
            saved.bossMaxStake = stakeInput.value;
            save();
        });

        const bosiButton = addLoopButton("BOSI", 0.25, () => {
            const maxStake = parseInt(stakeInput.value) || 0; // empty field = don't bid
            const boss = parseInt($(".bossBet > span").text());
            if (_CHT_bss[0] != my_id && (ifc_mode == "chat" || ifc_mode == "room") && maxStake > boss) {
                _DLG("boss", 2);
            }
        });
        bosiButton.title = "Gāž, kamēr likme ir zem maksimālās";
        bosiButton.style.gridColumn = "";
        makeRow(bosiButton, stakeInput);
    }
})(); 
