const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const dataDirectory = path.join(__dirname, "..", "data");
const dataFile = path.join(dataDirectory, "tickets.json");
const databaseFile = path.join(dataDirectory, "tickets.sqlite");

if (!fs.existsSync(dataDirectory)) fs.mkdirSync(dataDirectory, { recursive: true });
if (!fs.existsSync(dataFile)) fs.writeFileSync(dataFile, JSON.stringify({ tickets: {}, panelMessages: {} }, null, 2));

function read() {
  try {
    return JSON.parse(fs.readFileSync(dataFile, "utf8"));
  } catch (error) {
    console.error("Could not read persistent data; using a fresh store.", error);
    return { tickets: {}, panelMessages: {} };
  }
}

function write(store) {
  const temporaryFile = `${dataFile}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(store, null, 2));
  fs.renameSync(temporaryFile, dataFile);
}

const db = new Database(databaseFile);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS raid_protection (
    guild_id TEXT PRIMARY KEY,
    channel_id TEXT,
    softban_count INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS tickets (
    channel_id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    username TEXT,
    display_name TEXT,
    account_created_at INTEGER,
    inquiry TEXT,
    category TEXT NOT NULL,
    label TEXT,
    description TEXT,
    role_ids TEXT,
    short_id TEXT,
    claimed_by TEXT,
    status TEXT NOT NULL DEFAULT 'Awaiting Staff',
    priority TEXT NOT NULL DEFAULT 'Normal',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    panel_message_id TEXT,
    closed_at INTEGER,
    closed_by TEXT,
    closing_reason TEXT
  );
  CREATE TABLE IF NOT EXISTS ticket_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    actor_id TEXT,
    action TEXT NOT NULL,
    details TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS categories (
    key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    description TEXT,
    role_ids TEXT,
    category_id TEXT,
    disabled INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
  );
`);

try {
  db.prepare("SELECT close_request_reason FROM tickets LIMIT 1").get();
} catch {
  db.exec("ALTER TABLE tickets ADD COLUMN close_request_reason TEXT");
}

function ticketFromRow(row) {
  let roleIds = [];
  try {
    roleIds = JSON.parse(row.role_ids || "[]");
  } catch {
    roleIds = [];
  }
  return {
    ownerId: row.owner_id,
    username: row.username,
    displayName: row.display_name,
    accountCreatedAt: row.account_created_at,
    inquiry: row.inquiry,
    category: row.category,
    label: row.label,
    description: row.description,
    roleIds,
    shortId: row.short_id,
    claimedBy: row.claimed_by,
    status: row.status,
    priority: row.priority,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    panelMessageId: row.panel_message_id,
    closedAt: row.closed_at,
    closedBy: row.closed_by,
    closingReason: row.closing_reason,
    closeRequestReason: row.close_request_reason
  };
}

function saveTicket(channelId, ticket) {
  const now = Date.now();
  db.prepare(`
    INSERT INTO tickets (
      channel_id, owner_id, username, display_name, account_created_at, inquiry, category,
      label, description, role_ids, short_id, claimed_by, status, priority, created_at,
      updated_at, panel_message_id, closed_at, closed_by, closing_reason, close_request_reason
    ) VALUES (
      @channelId, @ownerId, @username, @displayName, @accountCreatedAt, @inquiry, @category,
      @label, @description, @roleIds, @shortId, @claimedBy, @status, @priority, @createdAt,
      @updatedAt, @panelMessageId, @closedAt, @closedBy, @closingReason, @closeRequestReason
    )
    ON CONFLICT(channel_id) DO UPDATE SET
      owner_id=excluded.owner_id,
      username=excluded.username,
      display_name=excluded.display_name,
      account_created_at=excluded.account_created_at,
      inquiry=excluded.inquiry,
      category=excluded.category,
      label=excluded.label,
      description=excluded.description,
      role_ids=excluded.role_ids,
      short_id=excluded.short_id,
      claimed_by=excluded.claimed_by,
      status=excluded.status,
      priority=excluded.priority,
      updated_at=excluded.updated_at,
      panel_message_id=excluded.panel_message_id,
      closed_at=excluded.closed_at,
      closed_by=excluded.closed_by,
      closing_reason=excluded.closing_reason,
      close_request_reason=excluded.close_request_reason
  `).run({
    channelId,
    ownerId: ticket.ownerId,
    username: ticket.username || "",
    displayName: ticket.displayName || "",
    accountCreatedAt: ticket.accountCreatedAt || 0,
    inquiry: ticket.inquiry || "",
    category: ticket.category,
    label: ticket.label || "",
    description: ticket.description || "",
    roleIds: JSON.stringify(ticket.roleIds || []),
    shortId: ticket.shortId || "",
    claimedBy: ticket.claimedBy || null,
    status: ticket.status || "Awaiting Staff",
    priority: ticket.priority || "Normal",
    createdAt: ticket.createdAt || now,
    updatedAt: now,
    panelMessageId: ticket.panelMessageId || null,
    closedAt: ticket.closedAt || null,
    closedBy: ticket.closedBy || null,
    closingReason: ticket.closingReason || null,
    closeRequestReason: ticket.closeRequestReason || null
  });
}

const legacyStore = read();
for (const [channelId, ticket] of Object.entries(legacyStore.tickets || {})) {
  if (!db.prepare("SELECT 1 FROM tickets WHERE channel_id = ?").get(channelId)) {
    saveTicket(channelId, ticket);
  }
}

module.exports = {
  getAllTickets() {
    return Object.fromEntries(db.prepare("SELECT * FROM tickets WHERE closed_at IS NULL").all().map((row) => [
      row.channel_id,
      ticketFromRow(row)
    ]));
  },
  getTicket(channelId) {
    const row = db.prepare("SELECT * FROM tickets WHERE channel_id = ?").get(channelId);
    return row ? ticketFromRow(row) : null;
  },
  saveTicket,
  deleteTicket(channelId) {
    db.prepare("UPDATE tickets SET closed_at = ?, status = 'Closed' WHERE channel_id = ?")
      .run(Date.now(), channelId);
  },
  findTicketByOwner(ownerId) {
    const row = db.prepare("SELECT * FROM tickets WHERE owner_id = ? AND closed_at IS NULL LIMIT 1").get(ownerId);
    return row ? { channelId: row.channel_id, ...ticketFromRow(row) } : null;
  },
  logEvent(channelId, actorId, action, details = "") {
    db.prepare("INSERT INTO ticket_events (channel_id, actor_id, action, details, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(channelId, actorId || null, action, details, Date.now());
  },
  getEvents(channelId) {
    return db.prepare("SELECT * FROM ticket_events WHERE channel_id = ? ORDER BY created_at ASC").all(channelId);
  },
  getStats() {
    const open = db.prepare("SELECT COUNT(*) AS count FROM tickets WHERE closed_at IS NULL").get().count;
    const claimed = db.prepare("SELECT COUNT(*) AS count FROM tickets WHERE closed_at IS NULL AND claimed_by IS NOT NULL").get().count;
    const unclaimed = db.prepare("SELECT COUNT(*) AS count FROM tickets WHERE closed_at IS NULL AND claimed_by IS NULL").get().count;
    const closed = db.prepare("SELECT COUNT(*) AS count FROM tickets WHERE closed_at IS NOT NULL").get().count;
    return { open, claimed, unclaimed, closed };
  },
  getRaidStats(guildId) {
    const row = db.prepare("SELECT channel_id, softban_count FROM raid_protection WHERE guild_id = ?").get(guildId);
    return row || { channel_id: null, softban_count: 0 };
  },
  setRaidChannel(guildId, channelId) {
    db.prepare(`
      INSERT INTO raid_protection (guild_id, channel_id, softban_count)
      VALUES (?, ?, 0)
      ON CONFLICT(guild_id) DO UPDATE SET channel_id = excluded.channel_id
    `).run(guildId, channelId);
  },
  incrementRaidCount(guildId) {
    db.prepare(`
      INSERT INTO raid_protection (guild_id, softban_count)
      VALUES (?, 1)
      ON CONFLICT(guild_id) DO UPDATE SET softban_count = softban_count + 1
    `).run(guildId);
  },
  savePanel(type, guildId, channelId, messageId) {
    const store = read();
    store.panelMessages ||= {};
    store.panelMessages[guildId] ||= {};
    store.panelMessages[guildId][type] = { channelId, messageId };
    write(store);
  },
  getPanels(guildId) {
    return read().panelMessages?.[guildId] || {};
  }
};
