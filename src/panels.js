const {
  AttachmentBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ModalBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");
const config = require("./config");
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const assetDirectory = path.join(__dirname, "..", "assets");

const agreementState = new Map();

function payload(container, { files = [] } = {}) {
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    allowedMentions: { parse: [] },
    ...(files.length ? { files } : {})
  };
}

function makeContainer(accentColor = config.community.primaryColor) {
  return new ContainerBuilder().setAccentColor(accentColor);
}

function addHeader(container, url, title, { divider = true } = {}) {
  const files = [];
  let mediaUrl = url;
  if (url && !/^https?:\/\//i.test(url)) {
    const filePath = path.join(assetDirectory, url);
    if (fs.existsSync(filePath)) {
      files.push(new AttachmentBuilder(filePath, { name: url }));
      mediaUrl = `attachment://${url}`;
    } else {
      mediaUrl = null;
    }
  }
  if (mediaUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(mediaUrl).setDescription(title)
      )
    );
    if (divider) container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
  }
  return files;
}

function informationPayload() {
  const container = makeContainer(config.community.tan);
  const files = addHeader(container, config.headers.information, "Florida State Roleplay - Information");
  const informationEmoji = config.information.emojiId
    ? `<:information:${config.information.emojiId}>`
    : "ℹ️";
  const introduction = config.information.introduction
    .replaceAll("**Florida State Roleplay**", "**Florida State Roleplay**");
  const mentions = (ids) => ids.map((id) => `<@${id}>`).join(" ");
  const directorship = [
    `• **Director:** ${mentions(config.leadership.director)}`,
    `• **Deputy Director:** ${mentions(config.leadership.deputyDirector)}`
  ].join("\n");
  const management = [
    `• **Community Manager(s):** ${config.leadership.communityManagers.map((id) => `<@${id}>`).join(" & ")}`,
    `• **Staff Manager(s):** ${config.leadership.staffManagers.map((id) => `<@${id}>`).join(" ")}`
  ].join("\n");
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${informationEmoji}  │  Information`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Florida State Roleplay\n${introduction}`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(directorship))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(management))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId("ocrp:information-category")
        .setPlaceholder("Select an information category")
        .addOptions(
          { label: "LEO Information", value: "leo", description: "Codes, signals, guidelines, and patrol procedures" },
          { label: "FAQ", value: "faq", description: "Community questions and server expectations" },
          { label: "Affiliations", value: "affiliations", description: "Departments, subdivisions, and partners" },
          { label: "Links", value: "links", description: "Official Roblox and Discord links" }
        )
    ));
  return payload(container, { files });
}

function emergencyControlPayload(call) {
  const container = makeContainer();
  const assignedUnits = Array.isArray(call.assignedUnits) ? call.assignedUnits : [];
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("## 911 Dispatch Controls"))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `**Call:** Call-${call.callNumber || "Unknown"}\n` +
      `**Status:** ${call.dispatchStatus || "Awaiting Dispatch"}\n` +
      `**Assigned Units:** ${assignedUnits.length ? assignedUnits.join(", ") : "Unassigned"}`
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`fsrp:911-claim|${call.callKey || "unknown"}`)
        .setLabel(call.claimedBy ? "Claimed" : "Claim Call")
        .setStyle(ButtonStyle.Success)
        .setDisabled(Boolean(call.claimedBy)),
      new ButtonBuilder()
        .setCustomId(`fsrp:911-unclaim|${call.callKey || "unknown"}`)
        .setLabel("Unclaim")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!call.claimedBy),
      new ButtonBuilder()
        .setCustomId(`fsrp:911-units|${call.callKey || "unknown"}`)
        .setLabel("Assign Units")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`fsrp:911-attach|${call.callKey || "unknown"}`)
        .setLabel("Self Attach")
        .setStyle(ButtonStyle.Primary)
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`fsrp:911-status|${call.callKey || "unknown"}`)
        .setLabel("Update Status")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`fsrp:911-close|${call.callKey || "unknown"}`)
        .setLabel("Close Call")
        .setStyle(ButtonStyle.Danger)
    ));
  return {
    ...payload(container),
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
  };
}

function emergencyStatusModal(callKey) {
  return new ModalBuilder()
    .setCustomId(`fsrp:911-status-modal|${callKey}`)
    .setTitle("Update 911 Status")
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("dispatch-status")
        .setLabel("Status")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("En Route, On Scene, Pending...")
        .setRequired(true)
        .setMaxLength(80)
    ));
}

function emergencyUnitsModal(callKey) {
  return new ModalBuilder()
    .setCustomId(`fsrp:911-units-modal|${callKey}`)
    .setTitle("Assign 911 Units")
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("unit-callsigns")
        .setLabel("Unit callsigns")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("T-01, L-02, M-03")
        .setRequired(true)
        .setMaxLength(300)
    ));
}

function emergencyCloseModal(callKey) {
  return new ModalBuilder()
    .setCustomId(`fsrp:911-close-modal|${callKey}`)
    .setTitle("Close 911 Call")
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("close-reason")
        .setLabel("Closing reason")
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder("Units cleared the scene...")
        .setRequired(true)
        .setMaxLength(1000)
    ));
}

function informationCategoryPayload(category) {
  const categories = {
    leo: ["## LEO Information", config.information.lEO],
    faq: ["## FAQ", config.information.faq],
    affiliations: ["## Affiliations", config.information.affiliations],
    links: ["## Links", [
      `**Roblox Group:** ${config.links.robloxGroup || "Not configured"}`,
      `**Roblox Game:** ${config.links.robloxGame || "Not configured"}`,
      `**Discord Invite:** ${config.links.discordInvite || "Not configured"}`
    ].join("\n")]
  };
  const [title, body] = categories[category] || categories.faq;
  const container = makeContainer();
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# Information\n${title}\n${body}`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("-# Use the dropdown on the main information panel to view another category."));
  return {
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: [container],
    allowedMentions: { parse: [] }
  };
}

function aboutPayload() {
  const container = makeContainer();
  addHeader(container, config.headers.about, "FLORIDA STATE ROLEPLAY - ABOUT US");
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("# ABOUT US\n## Florida State Roleplay"))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Our Founding\nFounded **${config.community.foundingDate}**, Florida State Roleplay serves Florida roleplayers through organized, realistic Emergency Response: Liberty County experiences.`))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Our Mission\n${config.about.mission}`))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Our Community\n${config.about.community}`))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Roleplay Standards\n${config.about.standards}`))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Our Goals for the Future\n${config.about.goals}`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("-# Florida State Roleplay • Florida"));
  return payload(container, { files });
}

function configuredCount(value) {
  if (value !== null && value !== undefined && value !== "") return String(value);
  return config.sessions.apiStatus === "unavailable" ? "Unavailable" : "Not configured";
}

function sessionsPayload() {
  const container = makeContainer(config.community.tan);
  const files = addHeader(container, config.headers.sessions, "FLORIDA STATE ROLEPLAY - SESSIONS", { divider: false });
  const playerValue = config.sessions.players !== null && config.sessions.maximumPlayers !== null
    ? `${config.sessions.players}/${config.sessions.maximumPlayers}`
    : configuredCount(config.sessions.players);
  const statSection = (label, description, value, customId) => new SectionBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${label}**\n${description}`))
    .setButtonAccessory(
      new ButtonBuilder()
        .setCustomId(customId)
        .setLabel(String(value))
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true)
    );

  container.addSectionComponents(
    statSection("Players", "How many players are currently in-game.", playerValue, "ocrp:session-stat:players"),
    statSection("Queue", "How many players are in the waiting queue.", configuredCount(config.sessions.queue), "ocrp:session-stat:queue"),
    statSection("Staff", "How many staff members are online.", configuredCount(config.sessions.staff), "ocrp:session-stat:staff")
  );

  const statusText = config.sessions.apiStatus === "connected"
    ? `Live status • Updated <t:${Math.floor(config.sessions.updatedAt / 1000)}:R>`
    : config.sessions.apiStatus === "unavailable"
      ? "Live status unavailable"
      : "Live status waiting for ER:LC API";
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${statusText}`));

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
  if (config.links.robloxGame) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Quick Join")
        .setStyle(ButtonStyle.Link)
        .setURL(config.links.robloxGame)
    ));
  } else {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("ocrp:sessions-unconfigured")
        .setLabel("Quick Join")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true)
    ));
  }
  container
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("-# Florida State Roleplay • Florida"));
  return payload(container, { files });
}

function raidProtectionPayload(count) {
  const container = makeContainer();
  const files = addHeader(container, config.raidProtection.banner, "Automated Security Channel");
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("## Automated Security Channel"))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("**Do not send messages here**"))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `> <:warning:${config.raidProtection.emojiId}> | Any messages sent by a user in this channel are detected automatically by our security systems and will result in a **softban** (kick). Please leave this channel clear.`
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("fsrp:raid-counter")
        .setLabel(`Softbans: ${count}`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true)
    ));
  return payload(container, { files });
}

async function emergencyCallPayload(call, players, guildId, channelId, expired = false) {
  const completed = call.status === "closed";
  const container = makeContainer(completed ? 0xef4444 : config.community.primaryColor);
  const files = [];
  const startedAt = call.startedAt || Math.floor(Date.now() / 1000);
  const assignedUnits = Array.isArray(call.assignedUnits) ? call.assignedUnits : [];
  const dispatchStatus = completed
    ? "911 Call Complete"
    : call.status === "expired"
      ? "Expired"
      : (call.dispatchStatus || "Awaiting Dispatch");
  const liveUnits = players
    .filter((player) => player.Location && Number.isFinite(Number(player.Location.LocationX)) && Number.isFinite(Number(player.Location.LocationZ)))
    .slice(0, 20);
  const nearby = liveUnits
    .filter((player) => typeof player.Callsign === "string" && player.Callsign)
    .slice(0, 6)
    .map((player) => {
      const location = player.Location || {};
      const postal = location.PostalCode ? `Postal ${location.PostalCode}` : "No postal";
      return `${player.Team || "Unit"} • ${player.Callsign} — ${postal}`;
    });

  let mapAttachmentName = null;
  const mapOutputDirectory = path.join(__dirname, "..", "data", "911-maps");
  fs.mkdirSync(mapOutputDirectory, { recursive: true });
  const mapFileName = `911-${String(call.callNumber || "call").replace(/[^a-z0-9]/gi, "-")}-${startedAt}.png`;
  mapAttachmentName = mapFileName;
  const mapOutputPath = path.join(mapOutputDirectory, mapFileName);
  const width = 600;
  const height = 600;
  const mapPath = path.join(assetDirectory, "erlc-map-official.png");
  if (fs.existsSync(mapPath)) {
    const base = await sharp(mapPath)
      .resize(width, height, { fit: "fill" })
      .png()
      .toBuffer();
    let postalPixels = {};
    const postalPixelFile = path.join(assetDirectory, "..", "data", "postal-pixels.json");
    if (fs.existsSync(postalPixelFile)) {
      try {
        postalPixels = JSON.parse(fs.readFileSync(postalPixelFile, "utf8"));
      } catch {}
    }
    const unitMarkers = liveUnits
      .filter((player) =>
        typeof player.Callsign === "string"
        && player.Callsign
        && player.Team !== "Civilian"
      )
      .slice(0, 20)
      .map((player) => {
        const postal = String(player.Location?.PostalCode || "");
        const point = postalPixels[postal]?.[0];
        if (!point) return "";
        const callsign = player.Callsign.replace(/[<&]/g, "");
        const color = player.Team === "Sheriff" ? "#f59e0b" : "#60a5fa";
        const labelWidth = Math.min(120, 38 + callsign.length * 7);
        return (
          `<circle cx="${point[0]}" cy="${point[1]}" r="8" fill="${color}" stroke="#ffffff" stroke-width="2"/>`
          + `<rect x="${point[0] + 8}" y="${point[1] - 12}" rx="4" ry="4" width="${labelWidth}" height="24" fill="#111827" fill-opacity=".94"/>`
          + `<text x="${point[0] + 14}" y="${point[1] + 4}" fill="#ffffff" font-family="Arial" font-size="13" font-weight="700">${callsign}</text>`
        );
      }).join("");
    const callerPostal = String(call.callerLocation?.PostalCode || "");
    const callerPoint = postalPixels[callerPostal]?.[0];
    const callerRadius = callerPoint
      ? (
        `<circle cx="${callerPoint[0]}" cy="${callerPoint[1]}" r="34" fill="#ef4444" fill-opacity=".16" stroke="#ef4444" stroke-width="3"/>`
        + `<circle cx="${callerPoint[0]}" cy="${callerPoint[1]}" r="6" fill="#ef4444" stroke="#ffffff" stroke-width="2"/>`
      )
      : "";
    await sharp(base)
      .composite([{
        input: Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${unitMarkers}${callerRadius}</svg>`),
        top: 0,
        left: 0
      }])
      .png()
      .toFile(mapOutputPath);
  } else {
    await sharp({
      create: {
        width,
        height,
        channels: 3,
        background: "#0f172a"
      }
    }).png().toFile(mapOutputPath);
  }
  files.push({ attachment: mapOutputPath, name: mapFileName });

  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      completed
        ? `# <:siren:1587602421247516824> | 911 Call Complete`
        : `# <:siren:1587602421247516824> | 911 Call Received`
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("## Incident Details"))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `*Caller: ${call.callerName ? `${call.callerName} (${call.callerId || "Unknown"})` : `Roblox ID ${call.callerId || "Unknown"}`
      }*\n*Vehicle: ${call.vehicle || "Unknown"}*\n*Plate Number: ${call.plate || "Unknown"}*\n*Incident Report: ${call.description || "No description provided"}*\n*Location: ${call.positionDescriptor || call.callerLocation?.StreetName || "Location unavailable"}${call.callerLocation?.PostalCode ? ` • Postal ${call.callerLocation.PostalCode}` : ""}*`
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addMediaGalleryComponents(
      mapAttachmentName
        ? new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL(`attachment://${mapAttachmentName}`)
            .setDescription("Live ERLC unit map")
        )
        : new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL("https://api.erlc.gg/maps/fall_blank.png")
            .setDescription("ERLC map")
        )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
          `## Dispatch\n*Dispatch Status: ${dispatchStatus}*\n` +
          `*Assigned Unit(s): ${assignedUnits.length ? assignedUnits.join(", ") : "Unassigned"}*\n` +
          `*Assigned Staff: ${call.claimedBy ? `<@${call.claimedBy}>` : "Unassigned"}*\n` +
          `*Units Nearby: ${nearby.length ? nearby.join(" | ") : "No live units reported"}*`
        ))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId(`fsrp:911-manage|${call.callKey || "unknown"}`)
            .setLabel("Manage Call")
            .setEmoji({ id: "1453646406135975937", name: "manage" })
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(expired || completed)
        )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      expired || completed
        ? new ButtonBuilder()
          .setCustomId(completed ? "fsrp:911-complete" : "fsrp:911-expired")
          .setLabel(completed ? "911 Call Complete" : "Call Expired")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
        : new ButtonBuilder()
          .setLabel("Open CAD")
          .setStyle(ButtonStyle.Link)
          .setURL(`https://discord.com/channels/${guildId}/${channelId}`)
    ));
  return payload(container, { files });
}

function supportPayload(page = 0) {
  const container = makeContainer();
  const files = addHeader(container, config.headers.support, "FLORIDA STATE ROLEPLAY - SUPPORT");
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(page === 0 ? "## Open a Ticket" : "## More Ticket Options"));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent("Pick the option that fits best. Your ticket is private, and the right team is notified straight away."));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

  const keys = [
    "general",
    "management",
    "staffReport",
    "partnership"
  ];
  const pageSize = 5;
  const pagedKeys = keys.slice(page * pageSize, (page + 1) * pageSize);
  for (const key of pagedKeys) {
    const ticketType = config.ticketTypes[key];
    const section = new SectionBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${ticketType.label}**\n${ticketType.description}`));
    const button = new ButtonBuilder()
      .setCustomId(`ocrp:ticket-start:${key}`)
      .setLabel(ticketType.buttonLabel)
      .setStyle(ButtonStyle.Secondary);
    if (ticketType.emojiId) {
      button.setEmoji({ id: ticketType.emojiId, name: key });
    }
    section.setButtonAccessory(button);
    container.addSectionComponents(section);
  }
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
  return payload(container, { files });
}

function welcomePayload(member, informationChannelId) {
  const frontEmoji = config.welcome.frontEmojiId
    ? `<:wave:${config.welcome.frontEmojiId}> `
    : "";
  const memberCount = member.guild.memberCount.toLocaleString();
  const informationButton = informationChannelId
    ? new ButtonBuilder()
      .setLabel("Information")
      .setStyle(ButtonStyle.Link)
      .setURL(`https://discord.com/channels/${member.guild.id}/${informationChannelId}`)
    : new ButtonBuilder()
      .setLabel("Information")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ocrp:welcome-member-count")
      .setLabel(memberCount)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji({ id: config.welcome.peopleEmojiId, name: "members" })
      .setDisabled(true),
    informationButton
  );

  return {
    content: `${frontEmoji}- Welcome <@${member.id}> to Florida State Roleplay — ${config.welcome.slogan}!`,
    components: [row],
    allowedMentions: { users: [member.id] }
  };
}

function agreementKey(userId, category) {
  return `${userId}:${category}`;
}

function agreementStateFor(userId, category) {
  if (!agreementState.has(agreementKey(userId, category))) {
    agreementState.set(agreementKey(userId, category), new Set());
  }
  return agreementState.get(agreementKey(userId, category));
}

function agreementPayload(userId, category, displayName) {
  const ticketType = config.ticketTypes[category];
  const accepted = agreementStateFor(userId, category);
  const container = makeContainer();
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## Hi, ${displayName}`))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`Before opening a **${ticketType.label}** ticket, please review and agree to the terms below. Tickets that break these terms may be closed without a response.`));

  for (let index = 0; index < config.ticketAgreement.length; index += 1) {
    const isAccepted = accepted.has(index);
    if (index > 0) container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(config.ticketAgreement[index]))
        .setButtonAccessory(new ButtonBuilder()
          .setCustomId(`ocrp:agreement:${category}:${index}`)
          .setLabel(isAccepted ? "Agreed" : "Agree")
          .setStyle(isAccepted ? ButtonStyle.Success : ButtonStyle.Secondary)
          .setDisabled(isAccepted))
    );
  }

  container
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ocrp:agreement-continue:${category}`)
        .setLabel("Continue")
        .setStyle(ButtonStyle.Success)
        .setDisabled(accepted.size !== config.ticketAgreement.length)
    ));
  return {
    ...payload(container),
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
  };
}

function acceptAgreement(userId, category, index) {
  if (Number.isInteger(index) && index >= 0 && index < config.ticketAgreement.length) {
    agreementStateFor(userId, category).add(index);
  }
  return agreementStateFor(userId, category).size === config.ticketAgreement.length;
}

function hasAcceptedAgreements(userId, category) {
  return agreementStateFor(userId, category).size === config.ticketAgreement.length;
}

function ticketInquiryModal(category) {
  const ticketType = config.ticketTypes[category];
  if (!ticketType) throw new Error("The selected ticket category is invalid.");

  return new ModalBuilder()
    .setCustomId(`ocrp:ticket-inquiry:${category}`)
    .setTitle(`${ticketType.label} Details`)
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("inquiry")
        .setLabel("Describe your inquiry")
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder("Include relevant details and any context staff should know.")
        .setRequired(true)
        .setMaxLength(1500)
    ));
}

function clearAgreement(userId, category) {
  agreementState.delete(agreementKey(userId, category));
}

function ticketRenameModal() {
  return new ModalBuilder()
    .setCustomId("ocrp:ticket-rename-modal")
    .setTitle("Rename Ticket")
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("ticket-name")
        .setLabel("Channel name")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("ticket-community-example")
        .setRequired(true)
        .setMaxLength(90)
    ));
}

function ticketMemberModal(action) {
  return new ModalBuilder()
    .setCustomId(`ocrp:ticket-${action}-modal`)
    .setTitle(`${action === "add" ? "Add" : "Remove"} Ticket Member`)
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("member-id")
        .setLabel("Discord user ID")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("123456789012345678")
        .setRequired(true)
        .setMaxLength(20)
    ));
}

function ticketCloseModal() {
  return new ModalBuilder()
    .setCustomId("ocrp:ticket-close-modal")
    .setTitle("Close Ticket")
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("closing-reason")
        .setLabel("Closing reason")
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder("Explain why this ticket is being closed.")
        .setRequired(true)
        .setMaxLength(1000)
    ));
}

function ticketCloseRequestModal() {
  return new ModalBuilder()
    .setCustomId("ocrp:ticket-close-request-modal")
    .setTitle("Close Request")
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("closing-reason")
        .setLabel("Reason")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("Resolved")
        .setValue("Resolved")
        .setRequired(true)
        .setMaxLength(1000)
    ));
}

function ticketCloseRequestPayload(ticket, reason, requesterId) {
  const container = makeContainer();
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("## Close Request"))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `<@${requesterId}> This ticket is ready to be closed. If the issue has been resolved, press **Confirm Close** below to close the ticket.`
    ))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Reason:** ${reason}`))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-close-kept-open")
        .setLabel("Keep Open")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-close-confirm")
        .setLabel("Confirm Close")
        .setStyle(ButtonStyle.Danger)
    ));
  return {
    ...payload(container),
    allowedMentions: {
      users: [ticket.ownerId, requesterId],
      roles: []
    }
  };
}

function ticketCloseCancelledPayload(ticket, staffId) {
  const container = makeContainer();
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("## Close Request"))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `<@${ticket.ownerId}> This close request was cancelled.`
    ))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `**Cancelled by:** <@${staffId}> This ticket will stay open.`
    ));
  return {
    ...payload(container),
    allowedMentions: { users: [ticket.ownerId, staffId], roles: [] }
  };
}

function ticketWelcomePayload(ticket) {
  const container = makeContainer();
  const files = addHeader(container, "assistancecsrp.png", "Florida State Roleplay - Assistance");
  const roleMentions = (ticket.roleIds || []).map((roleId) => `<@&${roleId}>`).join(" ");
  const accountCreatedAt = Math.floor(ticket.accountCreatedAt / 1000);
  const createdAt = Math.floor(ticket.createdAt / 1000);
  container
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(
          `## ${ticket.label}\nOpened <t:${createdAt}:R>\n${roleMentions}`
        ))
        .setButtonAccessory(
          new ButtonBuilder()
            .setCustomId("ocrp:ticket-controls")
            .setLabel("Manage")
            .setEmoji({ id: "1453646406135975937", name: "manage" })
            .setStyle(ButtonStyle.Secondary)
        )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## Your Request\n${ticket.inquiry}`
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      "## While You Wait\n" +
      "• Add anything that helps, like screenshots, clips or usernames.\n" +
      "• Staff will reply here, so there is no need to ping or DM them."
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `**Status:** ${ticket.claimedBy ? `🟢 Claimed by <@${ticket.claimedBy}>` : "🟡 Waiting for a staff member"}`
    ))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `${ticket.username} • ${ticket.ownerId} | Discord account made <t:${accountCreatedAt}:R>`
    ));
  return {
    ...payload(container, { files }),
    allowedMentions: {
      users: [ticket.ownerId],
      roles: ticket.roleIds || []
    }
  };
}

function ticketControlsPayload(ticket, isStaff) {
  const container = makeContainer();
  const staffRow = [];
  if (isStaff) {
    staffRow.push(
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-close")
        .setLabel("Close Ticket")
        .setEmoji("🔒")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-close-request")
        .setLabel("Close Request")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-rename")
        .setLabel("Rename Ticket")
        .setStyle(ButtonStyle.Secondary)
    );
  } else {
    staffRow.push(
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-close")
        .setLabel("Close Ticket")
        .setEmoji("🔒")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-close-request")
        .setLabel("Close Request")
        .setStyle(ButtonStyle.Danger)
    );
  }

  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## Staff Controls\nUse the buttons below to manage the ticket.\n${ticket.claimedBy ? `This ticket is currently claimed by <@${ticket.claimedBy}>.` : "This ticket is currently unclaimed."}`
    ));
  container.addActionRowComponents(new ActionRowBuilder().addComponents(...staffRow));

  if (isStaff) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-claim")
        .setLabel(ticket.claimedBy ? "Claimed" : "Claim Ticket")
        .setEmoji("🙋")
        .setStyle(ButtonStyle.Success)
        .setDisabled(Boolean(ticket.claimedBy)),
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-unclaim")
        .setLabel("Unclaim")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!ticket.claimedBy),
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-add")
        .setLabel("Add to Ticket")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("ocrp:ticket-remove")
        .setLabel("Remove From Ticket")
        .setStyle(ButtonStyle.Secondary)
    ));
  }
  return {
    ...payload(container),
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    allowedMentions: { users: ticket.claimedBy ? [ticket.claimedBy] : [] }
  };
}

module.exports = {
  informationPayload,
  informationCategoryPayload,
  aboutPayload,
  sessionsPayload,
  supportPayload,
  emergencyCallPayload,
  emergencyControlPayload,
  emergencyStatusModal,
  emergencyUnitsModal,
  emergencyCloseModal,
  raidProtectionPayload,
  welcomePayload,
  agreementPayload,
  acceptAgreement,
  hasAcceptedAgreements,
  clearAgreement,
  ticketInquiryModal,
  ticketRenameModal,
  ticketMemberModal,
  ticketCloseModal,
  ticketCloseRequestModal,
  ticketCloseRequestPayload,
  ticketCloseCancelledPayload,
  ticketWelcomePayload,
  ticketControlsPayload
};
