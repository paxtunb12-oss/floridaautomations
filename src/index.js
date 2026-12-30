const {
  ActionRowBuilder,
  ChannelType,
  Client,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits
} = require("discord.js");
const config = require("./config");
const store = require("./store");
const panels = require("./panels");
const {
  REST,
  Routes
} = require("discord.js");
const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  StreamType
} = require("@discordjs/voice");
const { Readable } = require("node:stream");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs");
const path = require("node:path");
const execFileAsync = promisify(execFile);
const ffmpegPath = require("ffmpeg-static");
process.env.FFMPEG_PATH = ffmpegPath;
const commands = require("./commands");
let erlcRetryAfterAt = 0;
let sessionJoinLogTimestamp = 0;
let sessionJoinPollTimer = null;
let emergencyPollTimer = null;
const dispatchConnections = new Map();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const ephemeral = { flags: MessageFlags.Ephemeral };

function isAdministrator(interaction) {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
  const roleIds = interaction.member?.roles?.cache
    ? [...interaction.member.roles.cache.keys()]
    : Array.isArray(interaction.member?.roles) ? interaction.member.roles : [];
  return [
    ...config.ids.administratorRoleIds,
    ...config.ids.managementRoleIds
  ].some((roleId) => roleIds.includes(roleId));
}

function isTicketStaff(interaction) {
  if (isAdministrator(interaction)) return true;
  const roleIds = interaction.member?.roles?.cache
    ? [...interaction.member.roles.cache.keys()]
    : Array.isArray(interaction.member?.roles) ? interaction.member.roles : [];
  return [...config.ids.managementRoleIds, config.ids.ticketStaffRoleId, config.ids.internalAffairsRoleId]
    .filter(Boolean)
    .some((roleId) => roleIds.includes(roleId));
}

function isErlcStaff(interaction) {
  if (isAdministrator(interaction)) return true;
  const roleIds = interaction.member?.roles?.cache
    ? [...interaction.member.roles.cache.keys()]
    : Array.isArray(interaction.member?.roles) ? interaction.member.roles : [];
  return config.ids.managementRoleIds.some((roleId) => roleIds.includes(roleId));
}

async function resolveErlcPlayer(input) {
  if (!config.sessions.apiKey) throw new Error("ERLC_API_KEY is not configured.");
  const response = await fetch("https://api.erlc.gg/v2/server?Players=true", {
    headers: { "server-key": config.sessions.apiKey },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`ER:LC API returned HTTP ${response.status}.`);
  const data = await response.json();
  const players = Array.isArray(data.Players) ? data.Players : [];
  const normalized = input.trim().toLowerCase();
  const match = players.find((player) => {
    const full = String(player.Player || "");
    const [username, robloxId] = full.split(":");
    return username.toLowerCase() === normalized
      || robloxId === normalized
      || full.toLowerCase() === normalized;
  });
  if (!match) throw new Error(`Could not find an in-game player matching "${input}".`);
  return String(match.Player || "").split(":")[0] || normalized;
}

async function runErlcCommand(command) {
  if (!config.sessions.apiKey) throw new Error("ERLC_API_KEY is not configured.");
  const response = await fetch("https://api.erlc.gg/v2/server/command", {
    method: "POST",
    headers: {
      "server-key": config.sessions.apiKey,
      "content-type": "application/json"
    },
    body: JSON.stringify({ command }),
    signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `ER:LC command returned HTTP ${response.status}.`);
  }
  return data.message || "Success";
}

function requireConfiguredGuild(interaction) {
  if (!config.guildId || interaction.guildId !== config.guildId) {
    throw new Error("This bot is not configured for the current server.");
  }
}

async function refreshSessionValues() {
  try {
    if (!config.sessions.apiKey) throw new Error("ERLC_API_KEY is not configured.");
    if (Date.now() < erlcRetryAfterAt) {
      throw new Error("ER:LC API rate-limit cooldown is active; the request was skipped.");
    }

    const response = await fetch("https://api.erlc.gg/v2/server?Players=true&Staff=true&Queue=true", {
      headers: { "server-key": config.sessions.apiKey },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("retry-after"));
        erlcRetryAfterAt = Date.now() + (retryAfter > 0 ? retryAfter * 1000 : 60_000);
      }
      const error = new Error(`ER:LC API returned HTTP ${response.status}.`);
      throw error;
    }

    const data = await response.json();
    if (!Number.isInteger(data.CurrentPlayers) || !Number.isInteger(data.MaxPlayers)
        || !Array.isArray(data.Queue) || !Array.isArray(data.Players)) {
      throw new Error("ER:LC API response did not include the expected players, capacity, queue, and player-list fields.");
    }

    config.sessions.players = data.CurrentPlayers;
    config.sessions.maximumPlayers = data.MaxPlayers;
    config.sessions.queue = data.Queue.length;
    config.sessions.staff = data.Players.filter((player) =>
      typeof player.Permission === "string" && player.Permission !== "Normal"
    ).length;
    config.sessions.apiStatus = "connected";
    config.sessions.updatedAt = Date.now();
    return null;
  } catch (error) {
    config.sessions.players = null;
    config.sessions.maximumPlayers = null;
    config.sessions.queue = null;
    config.sessions.staff = null;
    config.sessions.apiStatus = "unavailable";
    console.error("Could not retrieve live ER:LC server status:", error.message);
  }
}

async function postPanel(interaction, type) {
  requireConfiguredGuild(interaction);
  const payloads = {
    information: panels.informationPayload,
    about: panels.aboutPayload,
    sessions: panels.sessionsPayload,
    support: panels.supportPayload
  };
  if (type === "sessions") await refreshSessionValues();
  const payload = payloads[type]();
  const savedPanel = store.getPanels(interaction.guildId)[type];
  if (savedPanel?.channelId === interaction.channelId) {
    const existingMessage = await interaction.channel.messages.fetch(savedPanel.messageId).catch((error) => {
      if (error.code === 10008) return null;
      throw error;
    });
    if (existingMessage) {
      await existingMessage.edit(payload);
      await interaction.reply({ content: `Updated the ${type} panel.`, ...ephemeral });
      return;
    }
  }
  const sent = await interaction.channel.send(payload);
  store.savePanel(type, interaction.guildId, sent.channelId, sent.id);
  await interaction.reply({ content: `Posted the ${type} panel.`, ...ephemeral });
}

async function removeExistingBotPanels(channel) {
  const messages = await channel.messages.fetch({ limit: 100 });
  const botMessages = [...messages.values()].filter((message) => message.author.id === client.user.id);
  if (botMessages.length === 0) return;

  const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const recent = botMessages.filter((message) => message.createdTimestamp >= cutoff);
  const older = botMessages.filter((message) => message.createdTimestamp < cutoff);

  if (recent.length > 0) {
    await channel.bulkDelete(recent, true).catch(console.error);
  }
  for (const message of older) {
    await message.delete().catch(console.error);
  }
}

async function publishConfiguredPanels() {
  const payloads = {
    information: panels.informationPayload,
    about: panels.aboutPayload,
    sessions: panels.sessionsPayload,
    support: panels.supportPayload
  };

  for (const [type, channelId] of Object.entries(config.panelChannelIds)) {
    if (!channelId) continue;

    try {
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isTextBased() || !("send" in channel) || channel.guildId !== config.guildId) {
        throw new Error(`Configured ${type} channel ${channelId} is unavailable or not a text channel in the configured server.`);
      }

      const savedPanel = store.getPanels(config.guildId)[type];
      if (savedPanel?.channelId === channelId) {
        const existingMessage = await channel.messages.fetch(savedPanel.messageId).catch((error) => {
          if (error.code === 10008) return null;
          return null;
        });
        if (existingMessage) {
          await existingMessage.edit(type === "support" ? panels.supportPayload(0) : payloads[type]());
          console.log(`Updated the existing ${type} panel in channel ${channelId}.`);
          continue;
        }
      }
      if (type === "support") {
        const message = await channel.send(panels.supportPayload(0));
        store.savePanel(type, config.guildId, channelId, message.id);
        console.log(`Published one support panel in channel ${channelId}.`);
        continue;
      }
      const message = await channel.send(payloads[type]());
      store.savePanel(type, config.guildId, channelId, message.id);
      console.log(`Published one ${type} panel in channel ${channelId}.`);
    } catch (error) {
      console.error(`Could not publish configured ${type} panel:`, error);
    }
  }
}

async function publishSessionsAfterMembershipChange(guild) {
  if (!config.guildId || guild.id !== config.guildId) return;

  await refreshSessionValues();
  const savedPanel = store.getPanels(guild.id).sessions;
  const channelId = config.panelChannelIds.sessions || savedPanel?.channelId;
  if (!channelId) {
    console.error("Cannot post the refreshed Sessions panel: configure SESSIONS_CHANNEL_ID or post /sessions first.");
    return;
  }

  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || channel.guildId !== guild.id) {
    throw new Error(`Sessions channel ${channelId} is unavailable or not a text channel in the configured server.`);
  }

  if (savedPanel?.channelId === channelId) {
    const message = await channel.messages.fetch(savedPanel.messageId).catch((error) => {
      if (error.code === 10008) return null;
      throw error;
    });
    if (message) {
      await message.edit(panels.sessionsPayload());
      console.log(`Updated the existing Sessions panel after a Discord membership change in channel ${channel.id}.`);
      return;
    }
  }

  if (!("send" in channel)) {
    throw new Error(`Sessions channel ${channelId} cannot receive messages.`);
  }
  const message = await channel.send(panels.sessionsPayload());
  store.savePanel("sessions", guild.id, channel.id, message.id);
  console.log(`Posted the first Sessions panel in channel ${channel.id}.`);
}

async function editSavedSessionsPanel(guild) {
  if (!config.guildId || guild.id !== config.guildId) return false;

  await refreshSessionValues();
  const savedPanel = store.getPanels(guild.id).sessions;
  const channelId = config.panelChannelIds.sessions || savedPanel?.channelId;
  if (!savedPanel || !channelId) return false;

  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || channel.guildId !== guild.id) return false;
  const message = await channel.messages.fetch(savedPanel.messageId).catch((error) => {
    if (error.code === 10008) return null;
    throw error;
  });
  if (!message) return false;

  await message.edit(panels.sessionsPayload());
  return true;
}

async function pollErlcJoinLogs(guild) {
  if (!config.sessions.apiKey) return;
  if (Date.now() < erlcRetryAfterAt) return;

  try {
    const response = await fetch("https://api.erlc.gg/v1/server/joinlogs", {
      headers: { "server-key": config.sessions.apiKey },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("retry-after"));
        erlcRetryAfterAt = Date.now() + (retryAfter > 0 ? retryAfter * 1000 : 60_000);
      }
      return;
    }

    const logs = await response.json();
    if (!Array.isArray(logs) || logs.length === 0) return;

    const newestTimestamp = logs.reduce(
      (latest, entry) => Math.max(latest, Number(entry.Timestamp) || 0),
      0
    );
    if (sessionJoinLogTimestamp === 0) {
      sessionJoinLogTimestamp = newestTimestamp;
      return;
    }
    if (newestTimestamp <= sessionJoinLogTimestamp) return;

    sessionJoinLogTimestamp = newestTimestamp;
    await editSavedSessionsPanel(guild);
  } catch (error) {
    console.error("Could not poll ER:LC join logs:", error.message);
  }
}

function startSessionJoinLogPolling(guild) {
  if (sessionJoinPollTimer) clearInterval(sessionJoinPollTimer);
  sessionJoinPollTimer = setInterval(() => {
    pollErlcJoinLogs(guild).catch((error) => {
      console.error("ER:LC join-log polling failed:", error);
    });
  }, 15_000);
  sessionJoinPollTimer.unref();
}

async function refreshPanel(interaction, type) {
  requireConfiguredGuild(interaction);
  if (type === "sessions") await refreshSessionValues();
  const payloads = {
    information: panels.informationPayload,
    about: panels.aboutPayload,
    sessions: panels.sessionsPayload,
    support: panels.supportPayload
  };
  const panel = store.getPanels(interaction.guildId)[type];
  if (!panel) throw new Error(`No saved ${type} panel message exists. Run /setup first.`);
  const channel = await client.channels.fetch(panel.channelId);
  if (!channel?.isTextBased()) throw new Error("The saved panel channel is unavailable.");
  const message = await channel.messages.fetch(panel.messageId);
  await message.edit(payloads[type]());
  await interaction.reply({ content: `Updated the ${type} panel.`, ...ephemeral });
}

async function createTicket(interaction, category, inquiry) {
  requireConfiguredGuild(interaction);
  const ticketType = config.ticketTypes[category];
  if (!ticketType) throw new Error("The selected ticket category is invalid.");

  const existing = store.findTicketByOwner(interaction.user.id);
  if (existing) {
    const channel = await interaction.guild.channels.fetch(existing.channelId).catch(() => null);
    if (channel) {
      await interaction.reply({ content: `You already have an open ticket: <#${existing.channelId}>`, ...ephemeral });
      return;
    }
    store.deleteTicket(existing.channelId);
  }

  const categoryId = ticketType.categoryId;
  if (!categoryId) throw new Error(`The ${ticketType.label} category ID is not configured.`);
  const categoryChannel = await interaction.guild.channels.fetch(categoryId).catch(() => null);
  if (!categoryChannel || categoryChannel.type !== ChannelType.GuildCategory) {
    throw new Error(`The configured ${ticketType.label} ticket category is unavailable.`);
  }

  const me = await interaction.guild.members.fetchMe();
  const overwrites = [
    {
      id: interaction.guild.roles.everyone.id,
      deny: [PermissionFlagsBits.ViewChannel]
    },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles
      ]
    },
    {
      id: me.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.AttachFiles
      ]
    }
  ];

  for (const roleId of ticketType.roleIds) {
    const role = await interaction.guild.roles.fetch(roleId).catch(() => null);
    if (!role) throw new Error(`The configured role ${roleId} could not be found.`);
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory
      ]
    });
  }

  const shortId = `${Date.now().toString(36).slice(-6)}`.toUpperCase();
  const channelName = `ticket-${category}-${interaction.user.username}`
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .slice(0, 90);

  const channel = await interaction.guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: categoryChannel.id,
    topic: `FSRP ticket owner:${interaction.user.id}; category:${category}; short-id:${shortId}`,
    permissionOverwrites: overwrites,
    reason: `Support ticket opened by ${interaction.user.tag}`
  });

  const ticket = {
    ownerId: interaction.user.id,
    username: interaction.user.username,
    displayName: interaction.member?.displayName
      || interaction.member?.nick
      || interaction.user.globalName
      || interaction.user.username,
    accountCreatedAt: interaction.user.createdTimestamp,
    inquiry,
    category,
    label: ticketType.label,
    description: ticketType.description,
    roleIds: ticketType.roleIds,
    shortId,
    claimedBy: null,
    status: "Awaiting Staff",
    priority: "Normal",
    lastResponseAt: Date.now(),
    createdAt: Date.now()
  };
  try {
    const panelMessage = await channel.send(panels.ticketWelcomePayload(ticket));
    ticket.panelMessageId = panelMessage.id;
    store.saveTicket(channel.id, ticket);
    store.logEvent(channel.id, interaction.user.id, "ticket_created", `${ticket.label} - ${ticket.shortId}`);
  } catch (error) {
    await channel.delete("Ticket setup failed").catch((deleteError) => {
      console.error("Could not remove incomplete ticket channel:", deleteError);
    });
    throw error;
  }

  await interaction.reply({
    content: `Your ticket is ready: <#${channel.id}>`,
    ...ephemeral
  });
  panels.clearAgreement(interaction.user.id, category);
}

function ticketFromChannel(interaction) {
  const ticket = store.getTicket(interaction.channelId);
  if (!ticket) throw new Error("This command can only be used in a bot-created support ticket.");
  return ticket;
}

async function claimTicket(interaction) {
  const ticket = ticketFromChannel(interaction);
  if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can claim a ticket.");
  ticket.claimedBy = interaction.user.id;
  ticket.status = "In Progress";
  ticket.lastResponseAt = Date.now();
  store.saveTicket(interaction.channelId, ticket);
  store.logEvent(interaction.channelId, interaction.user.id, "ticket_claimed", `Claimed by ${interaction.user.tag}`);
  const publicPanel = await interaction.channel.messages.fetch(ticket.panelMessageId);
  await publicPanel.edit(panels.ticketWelcomePayload(ticket));
  await interaction.update(panels.ticketControlsPayload(ticket, true));
}

async function unclaimTicket(interaction) {
  const ticket = ticketFromChannel(interaction);
  if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can unclaim a ticket.");
  if (ticket.claimedBy && ticket.claimedBy !== interaction.user.id && !isAdministrator(interaction)) {
    throw new Error("Only the assigned staff member or an administrator can unclaim this ticket.");
  }
  ticket.claimedBy = null;
  ticket.status = "Awaiting Staff";
  ticket.lastResponseAt = Date.now();
  store.saveTicket(interaction.channelId, ticket);
  store.logEvent(interaction.channelId, interaction.user.id, "ticket_unclaimed", `Unclaimed by ${interaction.user.tag}`);
  const publicPanel = await interaction.channel.messages.fetch(ticket.panelMessageId);
  await publicPanel.edit(panels.ticketWelcomePayload(ticket));
  await interaction.update(panels.ticketControlsPayload(ticket, true));
}

async function closeTicket(interaction, closingReason = "Closed by staff") {
  const ticket = ticketFromChannel(interaction);
  if (interaction.user.id !== ticket.ownerId && !isTicketStaff(interaction)) {
    throw new Error("Only the ticket owner or authorized staff can close this ticket.");
  }

  let logChannel = null;
  const logChannelId = config.ticketLogChannelId;
  if (logChannelId) logChannel = await client.channels.fetch(logChannelId).catch(() => null);
  if (!logChannel || !logChannel.isTextBased()) {
    throw new Error("A transcript log channel is not configured. Configure TICKET_LOG_CHANNEL_ID or use /ticket set-log-channel.");
  }

  await createTranscript(interaction.channel, logChannel, ticket);
  ticket.status = "Closed";
  ticket.closedAt = Date.now();
  ticket.closedBy = interaction.user.id;
  ticket.closingReason = closingReason;
  store.saveTicket(interaction.channelId, ticket);
  store.logEvent(interaction.channelId, interaction.user.id, "ticket_closed", closingReason);
  await interaction.reply({ content: "Closing this ticket and posting its transcript.", ...ephemeral });
  store.deleteTicket(interaction.channelId);
  setTimeout(() => interaction.channel.delete("Ticket closed").catch(console.error), 1500);
}

async function createTranscript(channel, logChannel, ticket) {
  const messages = [];
  let before;
  for (let page = 0; page < 10; page += 1) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    messages.push(...batch.values());
    before = batch.last().id;
  }
  messages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  const lines = [
    `Florida State Roleplay Ticket Transcript`,
    `Ticket: ${ticket.shortId}`,
    `Category: ${ticket.label}`,
    `Owner: ${ticket.ownerId}`,
    `Claimed By: ${ticket.claimedBy || "Unclaimed"}`,
    `Created: ${new Date(ticket.createdAt).toISOString()}`,
    `Closed: ${new Date().toISOString()}`,
    "",
    ...messages.map((message) => {
      const content = message.content || "[No text content]";
      return `[${message.createdAt.toISOString()}] ${message.author.tag}: ${content}`;
    })
  ];
  await logChannel.send({
    content: `## Ticket Transcript • ${ticket.shortId}\nOwner: <@${ticket.ownerId}> • Category: ${ticket.label}`,
    files: [{
      attachment: Buffer.from(lines.join("\n"), "utf8"),
      name: `ticket-${ticket.shortId}.txt`
    }]
  });
}

async function transcriptTicket(interaction) {
  const ticket = ticketFromChannel(interaction);
  if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can generate transcripts.");
  if (!config.ticketLogChannelId) throw new Error("No transcript log channel is configured.");
  const logChannel = await client.channels.fetch(config.ticketLogChannelId).catch(() => null);
  if (!logChannel || !logChannel.isTextBased()) throw new Error("The configured transcript log channel is unavailable.");
  await createTranscript(interaction.channel, logChannel, ticket);
  await interaction.reply({ content: "A transcript has been posted to the ticket log.", ...ephemeral });
}

client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      requireConfiguredGuild(interaction);
      if (["information", "about", "sessions", "support"].includes(interaction.commandName)) {
        await postPanel(interaction, interaction.commandName);
      } else if (interaction.commandName === "setup") {
        if (!isAdministrator(interaction)) throw new Error("This command is restricted to authorized administrators.");
        await postPanel(interaction, interaction.options.getString("panel", true));
      } else if (interaction.commandName === "refresh") {
        if (!isAdministrator(interaction)) throw new Error("This command is restricted to authorized administrators.");
        await refreshPanel(interaction, interaction.options.getString("panel", true));
      } else if (interaction.commandName === "say") {
        if (!isAdministrator(interaction)) {
          throw new Error("This command is restricted to authorized administrators.");
        }
        const message = interaction.options.getString("message", true).trim();
        if (!message) throw new Error("Enter a non-empty message.");
        await interaction.channel.send({
          content: message,
          allowedMentions: { parse: [] }
        });
        await interaction.reply({ content: "Message sent.", ...ephemeral });
      } else if (interaction.commandName === "ticket") {
        if (!isAdministrator(interaction)) throw new Error("This command is restricted to authorized administrators.");
        if (interaction.options.getSubcommand() === "set-log-channel") {
          const channel = interaction.options.getChannel("channel", true);
          if (!channel.isTextBased()) throw new Error("The transcript log must be a text channel.");
          config.ticketLogChannelId = channel.id;
          await interaction.reply({ content: `Transcript log channel set for this session to <#${channel.id}>.\nFor restart persistence, set TICKET_LOG_CHANNEL_ID=${channel.id} in .env.`, ...ephemeral });
        } else if (interaction.options.getSubcommand() === "dashboard") {
          const stats = store.getStats();
          await interaction.reply({
            content: `## Ticket Dashboard\n**Open:** ${stats.open}\n**Claimed:** ${stats.claimed}\n**Unclaimed:** ${stats.unclaimed}\n**Closed:** ${stats.closed}`,
            ...ephemeral
          });
        } else {
          const count = Object.keys(store.getAllTickets()).length;
          await interaction.reply({
            content: `## Ticket Status\nPersistent open tickets: **${count}**\nTranscript log: ${config.ticketLogChannelId ? `<#${config.ticketLogChannelId}>` : "Not configured"}`,
            ...ephemeral
          });
        }
      } else if (interaction.commandName === "raid") {
        if (!isAdministrator(interaction)) throw new Error("This command is restricted to authorized administrators.");
        const channel = interaction.options.getChannel("channel", true);
        if (!channel?.isTextBased()) throw new Error("The raid-protection channel must be a text channel.");
        config.raidProtection.channelId = channel.id;
        store.setRaidChannel(interaction.guildId, channel.id);
        await publishRaidProtectionPanel(channel, true);
        await interaction.reply({
          content: `Raid protection is enabled in <#${channel.id}>.\nFor restart persistence, set RAID_CHANNEL_ID=${channel.id} in .env.`,
          ...ephemeral
        });
      } else if (interaction.commandName === "911") {
        if (!isAdministrator(interaction)) throw new Error("This command is restricted to authorized administrators.");
        if (interaction.options.getSubcommand() === "setup") {
          const channel = interaction.options.getChannel("channel", true);
          if (!channel?.isTextBased()) throw new Error("The 911 channel must be a text channel.");
          config.emergency.channelId = channel.id;
          await interaction.reply({
            content: `911 call notifications are enabled in <#${channel.id}>.\nFor restart persistence, set 911_CHANNEL_ID=${channel.id} in .env.`,
            ...ephemeral
          });
          startEmergencyCallPolling(interaction.guild);
        } else {
          await interaction.reply({
            content: `## 911 Status\nChannel: ${config.emergency.channelId ? `<#${config.emergency.channelId}>` : "Not configured"}\nAPI: ${config.emergency.apiKey ? "Configured" : "Missing ERLC_API_KEY"}\nPolling: ${emergencyPollTimer ? "Running" : "Stopped"}`,
            ...ephemeral
          });
        }
      } else if (interaction.commandName === "dispatch") {
        if (!isAdministrator(interaction)) throw new Error("This command is restricted to authorized administrators.");
        const subcommand = interaction.options.getSubcommand();
        if (subcommand === "setup") {
          const channel = interaction.options.getChannel("channel", true);
          if (!channel?.isVoiceBased?.()) throw new Error("The dispatch channel must be a voice channel.");
          config.dispatch.voiceChannelId = channel.id;
          await interaction.reply({
            content: `Dispatch voice channel set to **${channel.name}**.\nFor restart persistence, set DISPATCH_VOICE_CHANNEL_ID=${channel.id} in .env.`,
            ...ephemeral
          });
        } else if (subcommand === "test") {
          const text = interaction.options.getString("text", true);
          await interaction.deferReply(ephemeral);
          await speakDispatch(interaction.guild, text);
          await interaction.editReply({ content: "Dispatch test announced." });
        } else {
          await interaction.reply({
            content: `## AI Dispatch Status\nVoice Channel: ${config.dispatch.voiceChannelId ? `<#${config.dispatch.voiceChannelId}>` : "Not configured"}\nProvider: Microsoft Edge TTS\nCredentials: Not required\nVoice: ${config.dispatch.voice}`,
            ...ephemeral
          });
        }
      } else if (["admin-player", "mod-player", "message", "hint"].includes(interaction.commandName)) {
        if (!isErlcStaff(interaction)) throw new Error("Only authorized ER:LC management staff can use this command.");

        if (interaction.commandName === "admin-player") {
          const input = interaction.options.getString("player", true).trim();
          const player = await resolveErlcPlayer(input);
          const result = await runErlcCommand(`:admin ${player}`);
          await interaction.reply({ content: `Sent ER:LC admin command for **${player}**. ${result}`, ...ephemeral });
        } else if (interaction.commandName === "mod-player") {
          const input = interaction.options.getString("player", true).trim();
          const player = await resolveErlcPlayer(input);
          const result = await runErlcCommand(`:mod ${player}`);
          await interaction.reply({ content: `Sent ER:LC moderator command for **${player}**. ${result}`, ...ephemeral });
        } else if (interaction.commandName === "message") {
          const input = interaction.options.getString("player", true).trim();
          const text = interaction.options.getString("text", true).trim();
          const player = await resolveErlcPlayer(input);
          const result = await runErlcCommand(`:m ${player} ${text}`);
          await interaction.reply({ content: `Sent an in-game message to **${player}**. ${result}`, ...ephemeral });
        } else if (interaction.commandName === "hint") {
          const text = interaction.options.getString("text", true).trim();
          const result = await runErlcCommand(`:h ${text}`);
          await interaction.reply({ content: `Sent the server hint. ${result}`, ...ephemeral });
        }
      } else if (interaction.commandName === "moderation") {
        const subcommand = interaction.options.getSubcommand();
        const me = await interaction.guild.members.fetchMe();

        const requirePermission = (permission, label) => {
          if (!interaction.memberPermissions?.has(permission) && !isAdministrator(interaction)) {
            throw new Error(`You need ${label} permission to use this command.`);
          }
        };

        const target = ["kick", "ban", "timeout", "untimeout", "warn", "userinfo"].includes(subcommand)
          ? interaction.options.getUser("user")
          : null;
        const member = target ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;

        if (target) {
          if (target.id === interaction.user.id) throw new Error("You cannot moderate yourself.");
          if (target.id === me.id) throw new Error("I cannot moderate myself.");
          if (member && me.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
            throw new Error("I cannot moderate a member at or above my highest role.");
          }
          if (member && !isAdministrator(interaction)) {
            const requester = await interaction.guild.members.fetch(interaction.user.id);
            if (requester.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
              throw new Error("You cannot moderate a member at or above your highest role.");
            }
          }
        }

        if (subcommand === "kick") {
          requirePermission(PermissionFlagsBits.KickMembers, "Kick Members");
          if (!member) throw new Error("That member is not in the server.");
          const reason = interaction.options.getString("reason") || "Moderation action";
          await member.kick(reason);
          await interaction.reply({ content: `Kicked **${target.tag}** for: ${reason}`, ...ephemeral });
        } else if (subcommand === "ban") {
          requirePermission(PermissionFlagsBits.BanMembers, "Ban Members");
          if (!member) throw new Error("That member is not in the server.");
          const reason = interaction.options.getString("reason") || "Moderation action";
          const deleteDays = interaction.options.getInteger("delete-days") || 0;
          await member.ban({ reason, deleteMessageSeconds: deleteDays * 86400 });
          await interaction.reply({ content: `Banned **${target.tag}** for: ${reason}`, ...ephemeral });
        } else if (subcommand === "timeout") {
          requirePermission(PermissionFlagsBits.ModerateMembers, "Moderate Members");
          if (!member) throw new Error("That member is not in the server.");
          const minutes = interaction.options.getInteger("minutes", true);
          const reason = interaction.options.getString("reason") || "Moderation action";
          await member.timeout(minutes * 60_000, reason);
          await interaction.reply({ content: `Timed out **${target.tag}** for ${minutes} minute(s).`, ...ephemeral });
        } else if (subcommand === "untimeout") {
          requirePermission(PermissionFlagsBits.ModerateMembers, "Moderate Members");
          if (!member) throw new Error("That member is not in the server.");
          const reason = interaction.options.getString("reason") || "Moderation action";
          await member.timeout(null, reason);
          await interaction.reply({ content: `Removed timeout from **${target.tag}**.`, ...ephemeral });
        } else if (subcommand === "purge") {
          requirePermission(PermissionFlagsBits.ManageMessages, "Manage Messages");
          const amount = interaction.options.getInteger("amount", true);
          const filterUser = interaction.options.getUser("user");
          const fetched = await interaction.channel.messages.fetch({ limit: amount });
          const messages = filterUser
            ? [...fetched.values()].filter((message) => message.author.id === filterUser.id)
            : [...fetched.values()];
          if (!messages.length) throw new Error("No matching messages were found.");
          await interaction.channel.bulkDelete(messages, true);
          await interaction.reply({ content: `Deleted ${messages.length} message(s).`, ...ephemeral });
        } else if (subcommand === "warn") {
          requirePermission(PermissionFlagsBits.ModerateMembers, "Moderate Members");
          if (!member) throw new Error("That member is not in the server.");
          const reason = interaction.options.getString("reason", true);
          await target.send(`You received a warning in **${interaction.guild.name}**: ${reason}`).catch(() => null);
          await interaction.reply({ content: `Warned **${target.tag}**: ${reason}`, ...ephemeral });
        } else if (subcommand === "slowmode") {
          requirePermission(PermissionFlagsBits.ManageChannels, "Manage Channels");
          const seconds = interaction.options.getInteger("seconds", true);
          await interaction.channel.setRateLimitPerUser(seconds);
          await interaction.reply({ content: `Slowmode set to ${seconds} second(s).`, ...ephemeral });
        } else if (subcommand === "lock") {
          requirePermission(PermissionFlagsBits.ManageChannels, "Manage Channels");
          const reason = interaction.options.getString("reason") || "Channel locked";
          await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
            SendMessages: false
          }, { reason });
          await interaction.reply({ content: "Channel locked for members.", ...ephemeral });
        } else if (subcommand === "unlock") {
          requirePermission(PermissionFlagsBits.ManageChannels, "Manage Channels");
          const reason = interaction.options.getString("reason") || "Channel unlocked";
          await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
            SendMessages: null
          }, { reason });
          await interaction.reply({ content: "Channel unlocked for members.", ...ephemeral });
        } else if (subcommand === "userinfo") {
          requirePermission(PermissionFlagsBits.KickMembers, "Kick Members");
          if (!member) throw new Error("That member is not in the server.");
          await interaction.reply({
            content: `## Member Information\n**User:** ${target.tag}\n**ID:** ${target.id}\n**Joined:** <t:${Math.floor(member.joinedTimestamp / 1000)}:F>\n**Account Created:** <t:${Math.floor(target.createdTimestamp / 1000)}:F>\n**Top Role:** ${member.roles.highest}\n**Timeout:** ${member.isCommunicationDisabled() ? "Active" : "None"}`,
            ...ephemeral
          });
        }
      }
    } else if (interaction.isStringSelectMenu() && interaction.customId === "ocrp:information-category") {
      await interaction.reply(panels.informationCategoryPayload(interaction.values[0]));
    } else if (interaction.isButton()) {
      if (interaction.customId.startsWith("fsrp:911-")) {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized dispatch staff can manage 911 calls.");
        const [, callKey] = interaction.customId.split("|");
        const call = store.getEmergencyCall(callKey);
        if (!call) throw new Error("This 911 call could not be found.");

        if (interaction.customId.startsWith("fsrp:911-manage|")) {
          await interaction.reply(panels.emergencyControlPayload({
            ...call,
            callKey,
            callNumber: call.call_number,
            claimedBy: call.claimed_by,
            assignedUnits: call.assignedUnits,
            priority: call.priority,
            dispatchStatus: call.dispatchStatus
          }));
        } else if (interaction.customId.startsWith("fsrp:911-claim|")) {
          const updatedCall = store.updateEmergencyCall(callKey, { claimedBy: interaction.user.id, dispatchStatus: "Dispatched" });
          await refreshEmergencyCallEmbed(interaction.guild, updatedCall);
          await interaction.reply({ content: "911 call claimed.", ...ephemeral });
        } else if (interaction.customId.startsWith("fsrp:911-unclaim|")) {
          const updatedCall = store.updateEmergencyCall(callKey, { claimedBy: null, dispatchStatus: "Awaiting Dispatch" });
          await refreshEmergencyCallEmbed(interaction.guild, updatedCall);
          await interaction.reply({ content: "911 call unclaimed.", ...ephemeral });
        } else if (interaction.customId.startsWith("fsrp:911-units|")) {
          await interaction.showModal(panels.emergencyUnitsModal(callKey));
        } else if (interaction.customId.startsWith("fsrp:911-attach|")) {
          const currentUnits = Array.isArray(call.assignedUnits) ? call.assignedUnits : [];
          const userMention = `<@${interaction.user.id}>`;
          const assignedUnits = [...new Set([...currentUnits, userMention])];
          const updatedCall = store.updateEmergencyCall(callKey, {
            assignedUnits,
            dispatchStatus: "Units Assigned"
          });
          await refreshEmergencyCallEmbed(interaction.guild, updatedCall);
          await interaction.reply({
            content: `You were added to Assigned Unit(s): **${userMention}**`,
            ...ephemeral
          });
        } else if (interaction.customId.startsWith("fsrp:911-status|")) {
          await interaction.showModal(panels.emergencyStatusModal(callKey));
        } else if (interaction.customId.startsWith("fsrp:911-close|")) {
          await interaction.showModal(panels.emergencyCloseModal(callKey));
        }
      } else if (interaction.customId.startsWith("ocrp:ticket-start:")) {
        const category = interaction.customId.split(":")[2];
        const displayName = interaction.member?.displayName
          || interaction.member?.nick
          || interaction.user.globalName
          || interaction.user.username;
        await interaction.reply(panels.agreementPayload(interaction.user.id, category, displayName));
        // Ephemeral Components V2 interactions require a complete payload.
        interaction.editReply = interaction.editReply.bind(interaction);
      } else if (interaction.customId.startsWith("ocrp:agreement:")) {
        const [, , category, indexText] = interaction.customId.split(":");
        panels.acceptAgreement(interaction.user.id, category, Number(indexText));
        const displayName = interaction.member?.displayName
          || interaction.member?.nick
          || interaction.user.globalName
          || interaction.user.username;
        await interaction.update(panels.agreementPayload(interaction.user.id, category, displayName));
      } else if (interaction.customId.startsWith("ocrp:agreement-continue:")) {
        const category = interaction.customId.split(":")[2];
        if (!panels.hasAcceptedAgreements(interaction.user.id, category)) {
          throw new Error("You must accept all three agreements before continuing.");
        }
        await interaction.showModal(panels.ticketInquiryModal(category));
      } else if (interaction.customId === "ocrp:ticket-controls") {
        const ticket = ticketFromChannel(interaction);
        const isStaff = isTicketStaff(interaction);
        if (interaction.user.id !== ticket.ownerId && !isStaff) {
          throw new Error("Only the ticket owner or authorized staff can access ticket controls.");
        }
        await interaction.reply(panels.ticketControlsPayload(ticket, isStaff));
      } else if (interaction.customId === "ocrp:ticket-claim") {
        await claimTicket(interaction);
      } else if (interaction.customId === "ocrp:ticket-unclaim") {
        await unclaimTicket(interaction);
      } else if (interaction.customId === "ocrp:ticket-close") {
        await interaction.showModal(panels.ticketCloseModal());
      } else if (interaction.customId === "ocrp:ticket-close-request") {
        await interaction.showModal(panels.ticketCloseRequestModal());
      } else if (interaction.customId === "ocrp:ticket-close-kept-open") {
        const ticket = ticketFromChannel(interaction);
        ticket.closeRequestReason = null;
        ticket.status = "In Progress";
        store.saveTicket(interaction.channelId, ticket);
        store.logEvent(interaction.channelId, interaction.user.id, "close_request_cancelled", "Ticket kept open");
        await interaction.update(panels.ticketCloseCancelledPayload(ticket, interaction.user.id));
      } else if (interaction.customId === "ocrp:ticket-close-confirm") {
        const ticket = ticketFromChannel(interaction);
        await closeTicket(interaction, ticket.closeRequestReason || "Resolved");
      } else if (interaction.customId === "ocrp:ticket-rename") {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can rename this ticket.");
        await interaction.showModal(panels.ticketRenameModal());
      } else if (interaction.customId === "ocrp:ticket-add") {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can add users to this ticket.");
        await interaction.showModal(panels.ticketMemberModal("add"));
      } else if (interaction.customId === "ocrp:ticket-remove") {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can remove users from this ticket.");
        await interaction.showModal(panels.ticketMemberModal("remove"));
      } else if (interaction.customId === "ocrp:ticket-transcript") {
        await transcriptTicket(interaction);
      }
    } else if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("fsrp:911-")) {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized dispatch staff can manage 911 calls.");
        const [, callKey] = interaction.customId.split("|");
        if (interaction.customId.startsWith("fsrp:911-status-modal|")) {
          const status = interaction.fields.getTextInputValue("dispatch-status").trim();
          if (!status) throw new Error("Enter a dispatch status.");
          const updatedCall = store.updateEmergencyCall(callKey, { dispatchStatus: status });
          await refreshEmergencyCallEmbed(interaction.guild, updatedCall);
          await interaction.reply({ content: `911 call status updated to **${status}**.`, ...ephemeral });
        } else if (interaction.customId.startsWith("fsrp:911-units-modal|")) {
          const callsigns = interaction.fields.getTextInputValue("unit-callsigns")
            .split(",")
            .map((callsign) => callsign.trim())
            .filter(Boolean);
          if (!callsigns.length) throw new Error("Enter at least one unit callsign.");
          const updatedCall = store.updateEmergencyCall(callKey, { assignedUnits: callsigns, dispatchStatus: "Units Assigned" });
          await refreshEmergencyCallEmbed(interaction.guild, updatedCall);
          await interaction.reply({ content: `Assigned units: **${callsigns.join(", ")}**`, ...ephemeral });
        } else if (interaction.customId.startsWith("fsrp:911-close-modal|")) {
          const reason = interaction.fields.getTextInputValue("close-reason").trim();
          if (!reason) throw new Error("Enter a closing reason.");
          const closedCall = store.updateEmergencyCall(callKey, {
            status: "closed",
            dispatchStatus: "Closed",
            closedBy: interaction.user.id,
            closedAt: Date.now(),
            closeReason: reason
          });
          await refreshEmergencyCallEmbed(interaction.guild, closedCall);
          await interaction.reply({ content: "911 call closed.", ...ephemeral });
        }
      } else if (interaction.customId.startsWith("ocrp:ticket-inquiry:")) {
        const category = interaction.customId.split(":")[2];
        if (!panels.hasAcceptedAgreements(interaction.user.id, category)) {
          throw new Error("You must accept all ticket agreements before submitting an inquiry.");
        }
        const inquiry = interaction.fields.getTextInputValue("inquiry").trim();
        if (!inquiry) throw new Error("Add a brief description of your inquiry before submitting.");
        await createTicket(interaction, category, inquiry);
      } else if (interaction.customId === "ocrp:ticket-close-modal") {
        const reason = interaction.fields.getTextInputValue("closing-reason").trim();
        if (!reason) throw new Error("Enter a closing reason.");
        await closeTicket(interaction, reason);
      } else if (interaction.customId === "ocrp:ticket-close-request-modal") {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can request a ticket close.");
        const ticket = ticketFromChannel(interaction);
        const reason = interaction.fields.getTextInputValue("closing-reason").trim();
        if (!reason) throw new Error("Enter a closing reason.");
        ticket.closeRequestReason = reason;
        ticket.status = "Awaiting User";
        store.saveTicket(interaction.channelId, ticket);
        store.logEvent(interaction.channelId, interaction.user.id, "close_requested", reason);
        await interaction.reply(panels.ticketCloseRequestPayload(ticket, reason, interaction.user.id));
      } else if (interaction.customId === "ocrp:ticket-rename-modal") {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can rename this ticket.");
        ticketFromChannel(interaction);
        const name = interaction.fields.getTextInputValue("ticket-name")
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "-")
          .replace(/-+/g, "-")
          .slice(0, 100);
        if (!name) throw new Error("Enter a valid ticket channel name.");
        await interaction.channel.setName(name, "Support ticket renamed by staff");
        await interaction.reply({ content: `Ticket renamed to **${name}**.`, ...ephemeral });
      } else if (interaction.customId === "ocrp:ticket-add-modal") {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can add users to this ticket.");
        ticketFromChannel(interaction);
        const userId = interaction.fields.getTextInputValue("member-id").trim();
        const member = await interaction.guild.members.fetch(userId).catch(() => null);
        if (!member) throw new Error("Could not find that Discord user.");
        await interaction.channel.permissionOverwrites.edit(member.id, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
          AttachFiles: true
        });
        await interaction.reply({ content: `Added <@${member.id}> to the ticket.`, ...ephemeral });
      } else if (interaction.customId === "ocrp:ticket-remove-modal") {
        if (!isTicketStaff(interaction)) throw new Error("Only authorized ticket staff can remove users from this ticket.");
        const ticket = ticketFromChannel(interaction);
        const userId = interaction.fields.getTextInputValue("member-id").trim();
        if (userId === ticket.ownerId) throw new Error("The ticket owner cannot be removed.");
        const member = await interaction.guild.members.fetch(userId).catch(() => null);
        if (!member) throw new Error("Could not find that Discord user.");
        await interaction.channel.permissionOverwrites.edit(member.id, {
          ViewChannel: false,
          SendMessages: false,
          ReadMessageHistory: false
        });
        await interaction.reply({ content: `Removed <@${member.id}> from the ticket.`, ...ephemeral });
      }
    }
  } catch (error) {
    console.error("Interaction error:", error);
    const message = error?.message || "An unexpected error occurred.";
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content: `## Error\n${message}`, ...ephemeral }).catch(console.error);
    } else {
      await interaction.reply({ content: `## Error\n${message}`, ...ephemeral }).catch(console.error);
    }
  }
});

async function publishRaidProtectionPanel(channel, replace = false) {
  if (!channel?.isTextBased() || !("send" in channel)) {
    throw new Error("The configured raid-protection channel is unavailable.");
  }
  const stats = store.getRaidStats(channel.guildId);
  if (!replace) {
    const messages = await channel.messages.fetch({ limit: 100 });
    const existing = [...messages.values()].find((message) => message.author.id === client.user.id);
    if (existing) {
      await existing.edit(panels.raidProtectionPayload(stats.softban_count));
      return;
    }
  } else {
    await removeExistingBotPanels(channel);
  }
  await channel.send(panels.raidProtectionPayload(stats.softban_count));
}

async function updateRaidProtectionPanel(channel) {
  const stats = store.getRaidStats(channel.guildId);
  const messages = await channel.messages.fetch({ limit: 100 });
  const panel = [...messages.values()].find((message) =>
    message.author.id === client.user.id
  );
  if (panel) await panel.edit(panels.raidProtectionPayload(stats.softban_count));
}

async function synthesizeEdgeSpeech(text) {
  const tempDirectory = path.join(__dirname, "..", "data", "dispatch-audio");
  fs.mkdirSync(tempDirectory, { recursive: true });
  const fileName = `dispatch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`;
  const outputPath = path.join(tempDirectory, fileName);
  await execFileAsync("python", [
    "-m",
    "edge_tts",
    "--voice",
    config.dispatch.voice,
    "--rate",
    "-8%",
    "--text",
    text,
    "--write-media",
    outputPath,
    "--no-progress"
  ], {
    windowsHide: true,
    timeout: 30000
  });
  const audio = fs.readFileSync(outputPath);
  fs.unlinkSync(outputPath);
  return audio;
}

async function getDispatchConnection(guild) {
  if (!config.dispatch.voiceChannelId) {
    throw new Error("No dispatch voice channel is configured.");
  }
  const existing = dispatchConnections.get(guild.id);
  if (existing && existing.state.status !== VoiceConnectionStatus.Destroyed) return existing;
  const channel = await client.channels.fetch(config.dispatch.voiceChannelId).catch(() => null);
  if (!channel?.isVoiceBased?.()) throw new Error("The configured dispatch voice channel is unavailable.");
  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true
  });
  dispatchConnections.set(guild.id, connection);
  connection.on("error", (error) => {
    console.error("Discord voice connection error:", error.message);
    connection.destroy();
    dispatchConnections.delete(guild.id);
  });
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5000)
      ]);
    } catch {
      connection.destroy();
      dispatchConnections.delete(guild.id);
    }
  });
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 10000);
  } catch (error) {
    connection.destroy();
    dispatchConnections.delete(guild.id);
    throw new Error(`Could not connect to the dispatch voice channel: ${error.message}`);
  }
  return connection;
}

function nearbyUnitSummary(players) {
  return players
    .filter((player) =>
      player.Team !== "Civilian"
      && typeof player.Callsign === "string"
      && player.Callsign
    )
    .slice(0, 6)
    .map((player) => `${player.Callsign} ${player.Team || "unit"}`)
    .join(", ");
}

async function speakDispatch(guild, text) {
  const connection = await getDispatchConnection(guild);
  const audio = await synthesizeEdgeSpeech(text);
  const player = createAudioPlayer();
  connection.subscribe(player);
  const resource = createAudioResource(Readable.from(audio), {
    inputType: StreamType.Arbitrary,
    inlineVolume: false,
    ffmpegArgs: ["-i", "pipe:0", "-af", "volume=1.0"]
  });
  player.play(resource);
  await entersState(player, AudioPlayerStatus.Playing, 3000);
  await entersState(player, AudioPlayerStatus.Idle, 60000);
  connection.destroy();
  dispatchConnections.delete(guild.id);
}

async function refreshEmergencyCallEmbed(guild, call, players = []) {
  const channelId = call.channelId || call.channel_id || config.emergency.channelId;
  const messageId = call.messageId || call.message_id;
  if (!channelId || !messageId) return;

  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) return;

  await message.edit(await panels.emergencyCallPayload({
    callKey: call.callKey || call.call_key,
    callNumber: call.callNumber || call.call_number,
    callerId: call.callerId || call.caller_id,
    callerName: call.callerName,
    vehicle: call.vehicle,
    plate: call.plate,
    callerLocation: call.callerLocation,
    description: call.description,
    team: call.team,
    position: call.position || [],
    positionDescriptor: call.positionDescriptor || call.position_descriptor,
    startedAt: call.startedAt || call.started_at,
    expiredAt: call.expiredAt || call.expired_at,
    status: call.status,
    dispatchStatus: call.dispatchStatus || call.dispatch_status,
    claimedBy: call.claimedBy || call.claimed_by,
    assignedUnits: call.assignedUnits || [],
    priority: call.priority
  }, players, guild.id, channel.id, call.status === "expired"));
}

async function pollEmergencyCalls(guild) {
  if (!config.emergency.apiKey || !config.emergency.channelId) return;
  if (Date.now() < erlcRetryAfterAt) return;

  try {
    const response = await fetch(
      "https://api.erlc.gg/v2/server?EmergencyCalls=true&Players=true&Staff=true&Vehicles=true",
      {
        headers: { "server-key": config.emergency.apiKey },
        signal: AbortSignal.timeout(10000)
      }
    );
    if (!response.ok) {
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("retry-after"));
        erlcRetryAfterAt = Date.now() + (retryAfter > 0 ? retryAfter * 1000 : 60_000);
      }
      return;
    }

    const data = await response.json();
    const calls = Array.isArray(data.EmergencyCalls) ? data.EmergencyCalls : [];
    const players = Array.isArray(data.Players) ? data.Players : [];
    const vehicles = Array.isArray(data.Vehicles) ? data.Vehicles : [];
    const channel = await client.channels.fetch(config.emergency.channelId).catch(() => null);
    if (!channel?.isTextBased() || channel.guildId !== guild.id) return;

    const activeKeys = new Set();
    for (const raw of calls) {
      const callNumber = Number(raw.CallNumber) || 0;
      const startedAt = Number(raw.StartedAt) || Math.floor(Date.now() / 1000);
      const callKey = `${callNumber}:${startedAt}`;
      activeKeys.add(callKey);

      const existing = store.getEmergencyCall(callKey);
      const callerId = Number(raw.Caller) || null;
      const callerPlayer = players.find((player) => {
        const playerId = String(player.Player || "").split(":").at(-1);
        return callerId && playerId === String(callerId);
      });
      const callerName = callerPlayer
        ? String(callerPlayer.Player || "").split(":")[0]
        : null;
      const callerLocation = callerPlayer?.Location || null;
      const callerVehicle = vehicles.find((vehicle) =>
        vehicle.Owner === callerName ||
        String(vehicle.Owner) === String(callerName)
      );

      const call = {
        callKey,
        callNumber,
        callerId,
        callerName,
        vehicle: callerVehicle?.Name || "Unknown",
        plate: callerVehicle?.Plate || "Unknown",
        callerLocation,
        description: raw.Description || "No incident report provided",
        team: raw.Team || "Emergency",
        position: Array.isArray(raw.Position) ? raw.Position : [],
        positionDescriptor: raw.PositionDescriptor || callerLocation?.StreetName || "Location unavailable",
        startedAt,
        expiredAt: startedAt + (3 * 60 * 60),
        status: "active",
        dispatchStatus: "Awaiting Dispatch",
        channelId: channel.id
      };
      if (existing) {
        call.dispatchStatus = existing.dispatchStatus;
        call.claimedBy = existing.claimed_by;
        call.assignedUnits = existing.assignedUnits;
        call.priority = existing.priority;
        call.status = existing.status;
        call.messageId = existing.message_id;
        if (existing.status === "active" && existing.message_id) {
          const message = await channel.messages.fetch(existing.message_id).catch(() => null);
          if (message) {
            await message.edit(await panels.emergencyCallPayload(call, players, guild.id, channel.id));
          }
        }
        continue;
      }
      const sent = await channel.send(await panels.emergencyCallPayload(call, players, guild.id, channel.id));
      call.messageId = sent.id;
      store.saveEmergencyCall(call);
      if (config.dispatch.voiceChannelId) {
        const unitText = nearbyUnitSummary(players);
        const dispatchText =
          `New 911 call, Call ${call.callNumber || "unknown"}. ` +
          `Caller ${call.callerName || "unknown"}. ` +
          `Incident: ${call.description || "No description provided"}. ` +
          `Location: ${call.positionDescriptor || "location unavailable"}. ` +
          `${unitText ? `Nearby units: ${unitText}.` : ""}`;
        speakDispatch(guild, dispatchText).catch((error) => {
          console.error("Could not announce 911 call to voice dispatch:", error.message);
        });
      }
      setTimeout(async () => {
        await sent.delete().catch(() => null);
        store.updateEmergencyCall(callKey, {
          status: "expired",
          dispatchStatus: "Ongoing 911 Call Closed"
        });
      }, 30 * 60 * 1000).unref();
    }

    for (const active of store.getActiveEmergencyCalls()) {
      const thirtyMinutes = 30 * 60;
      if (Date.now() / 1000 - active.started_at >= thirtyMinutes) {
        if (active.message_id) {
          await channel.messages.delete(active.message_id).catch(() => null);
        }
        store.updateEmergencyCall(active.call_key, {
          status: "expired",
          dispatchStatus: "Ongoing 911 Call Closed"
        });
        continue;
      }
      if (activeKeys.has(active.call_key)) continue;
      const expiredAt = active.expired_at || (active.started_at + (3 * 60 * 60));
      if (Date.now() / 1000 < expiredAt) continue;
      if (!active.message_id) continue;

      const message = await channel.messages.fetch(active.message_id).catch(() => null);
      if (message) {
        await message.edit(await panels.emergencyCallPayload({
          callKey: active.call_key,
          callNumber: active.call_number,
          callerId: active.caller_id,
          description: active.description,
          team: active.team,
          position: active.position,
          positionDescriptor: active.position_descriptor,
          startedAt: active.started_at,
          expiredAt,
          dispatchStatus: "Expired",
          claimedBy: active.claimed_by,
          assignedUnits: active.assignedUnits,
          priority: active.priority
        }, players, guild.id, channel.id, true));
      }
      store.saveEmergencyCall({
        callKey: active.call_key,
        callNumber: active.call_number,
        callerId: active.caller_id,
        description: active.description,
        team: active.team,
        position: active.position,
        positionDescriptor: active.position_descriptor,
        startedAt: active.started_at,
        messageId: active.message_id,
        channelId: active.channel_id,
        expiredAt,
        status: "expired",
        dispatchStatus: "Expired",
        claimedBy: active.claimed_by,
        assignedUnits: active.assignedUnits,
        priority: active.priority
      });
    }
  } catch (error) {
    console.error("Could not poll ER:LC emergency calls:", error.message);
  }
}

function startEmergencyCallPolling(guild) {
  if (!guild) return;
  if (emergencyPollTimer) clearInterval(emergencyPollTimer);
  pollEmergencyCalls(guild);
  emergencyPollTimer = setInterval(() => pollEmergencyCalls(guild), 5_000);
  emergencyPollTimer.unref();
}

client.on("messageCreate", async (message) => {
  if (message.author.bot || message.system || !message.guild) return;
  const raidChannelId = config.raidProtection.channelId;
  if (!raidChannelId || message.channelId !== raidChannelId) return;
  if (!config.guildId || message.guild.id !== config.guildId) return;

  const member = await message.member?.fetch().catch(() => null)
    || await message.guild.members.fetch(message.author.id).catch(() => null);
  if (!member) return;

  const dmContent =
    `> <:shield:${config.raidProtection.emojiId}> | *You have triggered the **Florida Automations Raid Protection System** and have been softbanned (kicked) from the server.*`;
  await message.author.send(dmContent).catch(() => null);

  if (member.permissions.has(PermissionFlagsBits.Administrator)) return;

  await message.delete().catch(console.error);
  await member.kick("Automatic raid-protection honeypot trigger").catch(console.error);
  store.incrementRaidCount(message.guild.id);
  await updateRaidProtectionPanel(message.channel);
});

client.once("clientReady", async () => {
  console.log(`Florida State Roleplay bot logged in as ${client.user.tag}`);
  client.user.setActivity(config.status, { type: 0 });
  await refreshSessionValues();
  await publishConfiguredPanels();
  if (config.raidProtection.channelId) {
    const raidChannel = await client.channels.fetch(config.raidProtection.channelId).catch((error) => {
      console.error("Could not load the raid-protection channel:", error);
      return null;
    });
    if (raidChannel?.isTextBased()) {
      await publishRaidProtectionPanel(raidChannel).catch(console.error);
    }
  }
  startEmergencyCallPolling(client.guilds.cache.get(config.guildId));
  startSessionJoinLogPolling(client.guilds.cache.get(config.guildId));
});

client.on("guildMemberAdd", async (member) => {
  if (config.guildId && member.guild.id !== config.guildId) return;
  const channelId = config.welcome.channelId || member.guild.systemChannelId;
  if (channelId) {
    try {
      const channel = await member.guild.channels.fetch(channelId);
      if (!channel?.isTextBased() || !("send" in channel)) {
        throw new Error(`Welcome channel ${channelId} is unavailable or is not a message channel.`);
      }

      const savedInformationPanel = store.getPanels(member.guild.id).information;
      const informationChannelId = config.welcome.informationChannelId
        || savedInformationPanel?.channelId
        || "";
      await channel.send(panels.welcomePayload(member, informationChannelId));
    } catch (error) {
      console.error(`Could not send welcome for ${member.user.tag}:`, error);
    }
  } else {
    console.error(`Cannot send welcome for ${member.user.tag}: configure WELCOME_CHANNEL_ID or a system channel.`);
  }

});

async function registerCommands() {
  if (!config.token || !config.clientId || !config.guildId) {
    throw new Error("DISCORD_TOKEN, CLIENT_ID, and GUILD_ID must be set in .env.");
  }
  const rest = new REST({ version: "10" }).setToken(config.token);
  await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commands });
  console.log(`Registered ${commands.length} slash commands.`);
}

async function main() {
  await registerCommands();
  await client.login(config.token);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
