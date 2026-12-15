import { DurableObject } from "cloudflare:workers";
import houses from "./generated-house.json";
import { courses, challenge } from "./generated-engine.mjs";
import { verify } from "./verify.js";
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const error = (message, status = 400) => json({ error: message }, status);
const boardKey = (course, physics) => (physics === 2 ? course + ":v2" : course);
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "POST") {
      if (
        req.headers.get("origin") !== url.origin ||
        req.headers.get("content-type") !== "application/json"
      )
        return error("Use this game to submit.", 403);
      if (!(
        Number(req.headers.get("content-length")) > 0 &&
        Number(req.headers.get("content-length")) <= 12000
      ))
        return error("Invalid entry size.");
      if (!(await env.POSTS.limit({ key: req.headers.get("cf-connecting-ip") || "local" })).success)
        return error("Too many races. Try in a minute.", 429);
    }
    return env.DERBY.getByName("league-v1").fetch(req);
  },
};
export class Derby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS races(id TEXT PRIMARY KEY, course TEXT, racer TEXT, created INTEGER, guest TEXT, start INTEGER); CREATE TABLE IF NOT EXISTS board(course TEXT,player TEXT,id TEXT,name TEXT,score REAL,PRIMARY KEY(course,player)); CREATE INDEX IF NOT EXISTS scores ON board(course,score DESC);CREATE INDEX IF NOT EXISTS ranked ON board(id);CREATE INDEX IF NOT EXISTS age ON races(created)",
    );
  }
  verifyDaily(data) {
    return verify(data) ?? null;
  }
  async fetch(req) {
    const { pathname, searchParams } = new URL(req.url),
      sql = this.sql;
    const id = searchParams.get("id");
    const today = challenge();
    if (req.method === "GET" && pathname === "/api/board") {
      const physics = Number(searchParams.get("physics") ?? 1);
      if (physics !== 1 && physics !== 2) return error("Unknown physics version.");
      const category = searchParams.get("course");
      const daily = category === "daily";
      const course = daily ? today.course : category;
      if (!courses.includes(course)) return error("Choose a course.");
      const rows = sql
        .exec(
          "SELECT board.id,board.name,board.score,races.racer FROM board JOIN races ON races.id=board.id WHERE board.course=? ORDER BY board.score DESC,board.id LIMIT 20",
          boardKey(daily ? today.day : course, physics),
        )
        .toArray()
        .map(({ id, name, score, racer }) => ({ id, name, score, body: JSON.parse(racer).body }));
      if (!daily)
        for (const [id, { body, score }] of Object.entries(houses)) {
          if (body.course === course && body.physics === physics)
            rows.push({ id, name: body.name, score, body, house: true });
        }
      return json(rows.sort((a, b) => b.score - a.score).slice(0, 20));
    }
    const room = () => sql.exec("SELECT * FROM races WHERE id=?", id).toArray()[0];
    if (req.method === "GET" && pathname === "/api/race") {
      if (Object.hasOwn(houses, id))
        return json({ racer: houses[id], expires: 0, now: Date.now() });
      const r = room();
      if (!r || (r.created > 0 && r.created + 604800000 < Date.now()))
        return error("Challenge unavailable. Pick another rival.", 404);
      return json({
        racer: searchParams.has("wait") ? undefined : JSON.parse(r.racer),
        guest: r.guest ? JSON.parse(r.guest) : null,
        start: r.start,
        now: Date.now(),
        expires: r.created + 600000,
      });
    }
    if (req.method !== "POST" || !["/api/host", "/api/join", "/api/rank"].includes(pathname))
      return error("Unknown action.", 404);
    const data = await req.json().catch(() => null);
    if (!data) return error("Missing entry.");
    if (data.body?.day !== undefined && data.body.day !== today.day)
      return error("A new daily race has started. Reload to draw again.");
    // Keep the 720-trial daily search off the object serving live race reads.
    const racer = data.body?.day
      ? await this.env.DERBY.getByName(
          "daily-verifier-" + Math.floor(Math.random() * 8),
        ).verifyDaily(data)
      : verify(data);
    if (!racer)
      return error(
        "Invalid racer. Use a short name with letters or numbers and a connected drawing.",
      );
    const { course, name } = racer.body;
    if (pathname === "/api/join") {
      const r = room();
      const host = r && JSON.parse(r.racer).body;
      if (
        !r ||
        r.course !== course ||
        host.day !== racer.body.day ||
        (host.physics ?? 1) !== racer.body.physics ||
        r.guest ||
        r.created + 600000 < Date.now()
      )
        return error("Live seat unavailable. Race the saved challenger instead.", 409);
      const start = Date.now() + 4600;
      sql.exec("UPDATE races SET guest=?, start=? WHERE id=?", JSON.stringify(racer), start, id);
      return json({ start, now: Date.now(), score: racer.score });
    }
    const key = crypto.randomUUID();
    const insert = () =>
      sql.exec(
        "INSERT INTO races(id,course,racer,created) VALUES(?,?,?,?)",
        key,
        course,
        JSON.stringify(racer),
        pathname === "/api/host" ? Date.now() : racer.body.day ? Date.now() - 600001 : 0,
      );
    sql.exec("DELETE FROM board WHERE course < ?", challenge(Date.now() - 604800000).day);
    // Retain active leaderboard entries. Unlisted invitations expire after seven days.
    sql.exec(
      "DELETE FROM races WHERE id IN (SELECT id FROM races WHERE created>0 AND created<? AND NOT EXISTS (SELECT 1 FROM board WHERE board.id=races.id) LIMIT 10)",
      Date.now() - 604800000,
    );
    if (pathname === "/api/host") {
      insert();
      return json({ id: key, score: racer.score });
    }
    if (typeof data.player !== "string" || !/^[0-9a-f-]{36}$/.test(data.player))
      return error("No player ID.");
    const player = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data.player))),
    ).join(".");
    const category = boardKey(racer.body.day ?? course, racer.body.physics);
    const best = sql
      .exec("SELECT * FROM board WHERE course=? AND player=?", category, player)
      .toArray()[0];
    if (best && best.score >= racer.score) return json({ improved: false, score: best.score });
    this.ctx.storage.transactionSync(() => {
      if (best) sql.exec("UPDATE races SET created=? WHERE id=?", Date.now() - 600001, best.id);
      insert();
      sql.exec(
        "INSERT OR REPLACE INTO board VALUES(?,?,?,?,?)",
        category,
        player,
        key,
        name,
        racer.score,
      );
    });
    return json({ improved: true, score: racer.score });
  }
}
