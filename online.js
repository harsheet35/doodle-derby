if (location.protocol !== "file:") {
  const dialog = $("arena"),
    panel = $("panel"),
    notice = $("notice");
  let session;
  function openPanel(title) {
    session?.abort();
    session = new AbortController();
    $("heading").textContent = title;
    notice.textContent = "";
    panel.replaceChildren();
    if (!dialog.open) dialog.showModal();
    return session.signal;
  }
  $("dismiss").onclick = () => dialog.close();
  dialog.onclose = () => session.abort();
  function add(tag, text, parent = panel) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function action(text, fn) {
    const button = add("button", text);
    button.className = "primary";
    button.onclick = fn;
  }
  async function api(path, data, signal) {
    const res = await fetch("/api/" + path, {
      signal,
      cache: "no-store",
      ...(data && {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    });
    const value = await res.json();
    if (!res.ok)
      throw Object.assign(new Error(value.error || "Race unavailable."), { status: res.status });
    return value;
  }
  function failed(e) {
    if (e.name !== "AbortError")
      notice.textContent =
        e instanceof TypeError || e instanceof SyntaxError
          ? "Connection lost. Close and retry."
          : e.message;
  }
  const lengths = (n) => n.toFixed(2) + " lengths";
  function thumbnail(link, body) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    const { points, edges } = body;
    const start = (k) => Math.min(...points.map((p) => p[k])) - 14;
    svg.setAttribute("viewBox", [start("x"), start("y"), 158, 158].join(" "));
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("stroke", ["#e43c35", "#17885b", "#b76e00", "#6454ce"][body.kind]);
    path.setAttribute("stroke-width", 17);
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute(
      "d",
      edges
        .map(
          ([a, b]) => "M" + points[a].x + " " + points[a].y + "L" + points[b].x + " " + points[b].y,
        )
        .join(""),
    );
    svg.append(path);
    link.prepend(svg);
  }
  let request = 0;
  async function target() {
    const n = ++request,
      link = $("target");
    link.hidden = true;
    if (onlineRival || id) return;
    try {
      const rows = await api(
        "board?physics=" + activePhysics() + "&course=" + (daily ? "daily" : $("course").value),
      );
      if (n !== request || !rows.length) return;
      const first = rows[0];
      link.textContent =
        "Beat " + (first.house ? "house" : "#1") + " · " + first.score.toFixed(2) + " ↗";
      link.href = "/?ghost=" + first.id;
      link.hidden = false;
    } catch {}
  }
  function board(course) {
    const signal = openPanel(course === "daily" ? "Daily leaderboard" : "Global leaderboard");
    const select = $("course").cloneNode(true);
    select.removeAttribute("id");
    select.setAttribute("aria-label", "Leaderboard course");
    select.hidden = select.disabled = false;
    select.add(new Option("Daily · " + challenge().day, "daily"), 0);
    select.value = course;
    select.onchange = () => board(select.value);
    panel.append(select);
    add("p", "Top 20 · Distance in body lengths. Pick a ghost to race.");
    notice.textContent = "Loading records…";
    api("board?physics=" + activePhysics() + "&course=" + course, null, signal)
      .then((rows) => {
        notice.textContent = rows.length
          ? ""
          : "No records yet. Train a creature and post the first score.";
        for (const [i, row] of rows.entries()) {
          const link = add("a", i + 1 + ". " + row.name);
          link.href = "/?ghost=" + row.id;
          if (row.body) thumbnail(link, row.body);
          if (row.house) add("small", "House", link);
          add("span", row.score.toFixed(2) + " ↗", link);
          link.setAttribute(
            "aria-label",
            "Race " + (row.house ? "house racer " : "") + row.name + ", " + lengths(row.score),
          );
        }
      })
      .catch(failed);
  }
  $("league").hidden = false;
  $("league").onclick = () => board(daily ? "daily" : $("course").value);
  function match(a, b, room) {
    const signal = openPanel("Race day");
    const start = performance.now() + room.start - room.now;
    const trial = (r) =>
      generations({ ...r.body, physics: r.body.physics ?? 1, replay: r.genes }).next().value;
    const h = {
      top: a.body,
      bottom: b.body,
      topLabel: "1 · " + a.body.name,
      bottomLabel: "2 · " + b.body.name,
      first: trial(a),
      best: trial(b),
      gen: b.gen,
      course: a.body.course,
      duel: true,
    };
    h.first.score = a.score * 130;
    h.best.score = b.score * 130;
    const c = add("canvas", "");
    const w = Math.round(panel.clientWidth),
      height = 384;
    c.width = w * 2;
    c.height = height * 2;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    fit(h, w, height);
    const draw = painter(ctx, w, height).raceFrame;
    function frame(t) {
      if (signal.aborted) return;
      const elapsed = t - start;
      draw(h, Math.max(0, elapsed));
      const title =
        elapsed < 0 ? "Ready · " + Math.ceil(-elapsed / 1000) : elapsed < 3500 ? "Go!" : verdict(h);
      if ($("heading").textContent !== title) $("heading").textContent = title;
      if (elapsed < 3500) requestAnimationFrame(frame);
      else {
        notice.textContent =
          "Lane 1 · " + a.score.toFixed(3) + "   /   Lane 2 · " + b.score.toFixed(3) + " lengths";
        action("Replay", () => match(a, b, { start: 1000, now: 0 }));
      }
    }
    frame(performance.now());
  }
  async function wait(id, entry, signal) {
    const link = add("input", "");
    link.value = location.origin + "/?race=" + id;
    link.readOnly = true;
    link.setAttribute("aria-label", "Challenge URL");
    link.onclick = () => link.select();
    action("Copy again", async (e) => {
      try {
        await navigator.clipboard.writeText(link.value);
        e.target.textContent = "Copied!";
      } catch {
        link.select();
        e.target.textContent = "Select and copy above";
      }
    });
    add(
      "p",
      "Anyone with this link can race your ghost for seven days. Stay here to watch the first friend join live within ten minutes.",
    );
    const status = add("p", "Live seat open");
    if (navigator.share)
      action("Share result", () =>
        navigator
          .share({
            title: "Doodle Derby",
            text:
              (entry.body.day ? "Daily " + entry.body.day + " · " : "") +
              entry.body.name +
              " ran " +
              lengths(entry.score) +
              ". Can you beat it?",
            url: link.value,
          })
          .catch(() => {}),
      );
    try {
      await navigator.clipboard.writeText(link.value);
      if (!signal.aborted) notice.textContent = "Ghost link copied!";
    } catch {
      if (!signal.aborted) {
        notice.textContent = "Select and copy your link above.";
        link.select();
      }
    }
    while (!signal.aborted) {
      try {
        const room = await api("race?id=" + id + "&wait=1", null, signal);
        if (room.guest) return match(entry, room.guest, room);
        if (room.expires <= room.now) {
          status.textContent = "Live seat closed. Your ghost is still available.";
          return;
        }
        status.textContent =
          "Waiting for a friend · " + Math.ceil((room.expires - room.now) / 1000) + "s";
      } catch (e) {
        if (signal.aborted) return;
        status.textContent = "Reconnecting…";
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  const params = new URLSearchParams(location.search);
  const id = encodeURIComponent(params.get("race") || params.get("ghost") || "");
  let challenger;
  function ghost() {
    $("join").hidden = true;
    $("invite").firstChild.textContent =
      "Ghost race · Beat " + onlineRival.name + " · " + lengths(challenger.score);
  }
  for (const key of ["host", "rank", "join"]) {
    const button = $(key);
    button.hidden = key === "join";
    button.onclick = () => {
      if (!play) return;
      const entry = {
        body: { ...model, name: $("name").value || model.name },
        genes: result.genes,
        gen: result.gen,
        score: result.best.score / 130,
      };
      const signal = openPanel(button.textContent);
      const name = key === "rank" ? add("input", "") : null;
      if (name) {
        name.value = $("name").value;
        name.maxLength = 16;
        name.setAttribute("aria-label", "Racer name");
        name.select();
      }
      add("p", "Best run · G" + entry.gen + " · " + lengths(entry.score));
      add(
        "p",
        "Shares your creature’s name, drawing and trained controller " +
          (key === "rank"
            ? "publicly on this course’s leaderboard. Only your best score from this browser counts."
            : "with anyone who has the link."),
      );
      const submit = async (e) => {
        if (name) entry.body.name = name.value.trim();
        if (e) e.target.disabled = true;
        notice.textContent = "Checking run…";
        try {
          const { body, genes, gen } = entry;
          const data = { body, genes, gen };
          if (key === "rank") {
            data.player = localStorage.derbyPlayer ||= crypto.randomUUID();
          }
          const response = await api(key + (key === "join" ? "?id=" + id : ""), data, signal);
          panel.replaceChildren();
          if (key === "rank") {
            $("name").value = body.name;
            notice.textContent =
              (response.improved ? "Posted! " : "Your existing best stands at ") +
              lengths(response.score);
            action("View leaderboard", () => board(body.day ? "daily" : body.course));
          } else if (key === "host") {
            entry.score = response.score;
            wait(response.id, entry, signal);
          } else {
            entry.score = response.score;
            ghost();
            match(challenger, entry, response);
          }
        } catch (err) {
          if (err.status === 409) {
            ghost();
            e.target.remove();
          } else if (e) e.target.disabled = false;
          failed(err);
        }
      };
      if (key === "host") submit();
      else action(key === "rank" ? "Post publicly" : "Start countdown", submit);
    };
  }
  document.addEventListener("trackchange", target);
  if (!id && params.has("daily")) chooseDaily(challenge());
  else target();
  if (id) {
    const banner = $("invite");
    banner.hidden = false;
    banner.textContent = "Loading challenger…";
    $("daily").inert =
      $("tools").inert =
      $("draw").inert =
      $("view").inert =
      $("setup").inert =
      $("go").disabled =
        true;
    api("race?id=" + id, null, AbortSignal.timeout(10000))
      .then((room) => {
        challenger = room.racer;
        onlineRival = { ...challenger, name: challenger.body.name };
        $("course").value = challenger.body.course;
        if (challenger.body.day === challenge().day) chooseDaily(challenge());
        else setup();
        $("course").disabled = $("rival").disabled = true;
        $("next").hidden = true;
        roster();
        showRecord();
        const live =
          (!challenger.body.day || !!daily) &&
          params.has("race") &&
          !room.guest &&
          room.expires > room.now;
        $("join").hidden = !live;
        banner.textContent =
          (activePhysics() === 1 ? "Legacy race · Beat " : "Beat ") +
          onlineRival.name +
          " · " +
          lengths(challenger.score) +
          (live ? ". Train, then tap Join live race." : " · Ghost race");
        if (live) setTimeout(ghost, room.expires - room.now);
      })
      .catch(() => (banner.textContent = "Challenge unavailable. Try the leaderboard."))
      .finally(() => {
        add("a", "Leave", banner).href = "/";
        $("daily").inert =
          $("tools").inert =
          $("draw").inert =
          $("view").inert =
          $("setup").inert =
            false;
        $("go").disabled = points.length < 2;
      });
  }
}
