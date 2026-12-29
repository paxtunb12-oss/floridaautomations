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
  return payload(container);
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
