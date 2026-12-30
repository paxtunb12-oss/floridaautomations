const { SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");

const commands = [
  new SlashCommandBuilder()
    .setName("information")
    .setDescription("Send the Florida State Roleplay information panel."),

  new SlashCommandBuilder()
    .setName("about")
    .setDescription("Send the Florida State Roleplay About Us panel."),

  new SlashCommandBuilder()
    .setName("sessions")
    .setDescription("Send the Florida State Roleplay sessions panel."),

  new SlashCommandBuilder()
    .setName("support")
    .setDescription("Send the Florida State Roleplay support ticket panel."),

  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Post a configured community panel.")
    .addStringOption((option) => option
      .setName("panel")
      .setDescription("Panel to post")
      .setRequired(true)
      .addChoices(
        { name: "Information", value: "information" },
        { name: "About Us", value: "about" },
        { name: "Sessions", value: "sessions" },
        { name: "Support", value: "support" }
      )),

  new SlashCommandBuilder()
    .setName("say")
    .setDescription("Send a message as the bot in this channel.")
    .addStringOption((option) => option
      .setName("message")
      .setDescription("Message for the bot to send")
      .setRequired(true)
      .setMinLength(1)
      .setMaxLength(2000)
    ),

  new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Manage ticket settings.")
    .addSubcommand((subcommand) => subcommand
      .setName("status")
      .setDescription("Show persistent ticket and configuration status.")
    )
    .addSubcommand((subcommand) => subcommand
      .setName("dashboard")
      .setDescription("Show ticket statistics and assignment totals.")
    )
    .addSubcommand((subcommand) => subcommand
      .setName("set-log-channel")
      .setDescription("Set the channel used for closed-ticket transcripts.")
      .addChannelOption((option) => option
        .setName("channel")
        .setDescription("Transcript log channel")
        .setRequired(true)
      )),

  new SlashCommandBuilder()
    .setName("raid")
    .setDescription("Configure raid-protection honeypot.")
    .addSubcommand((subcommand) => subcommand
      .setName("setup")
      .setDescription("Post and enable the raid-protection honeypot in a channel.")
      .addChannelOption((option) => option
        .setName("channel")
        .setDescription("Honeypot channel")
        .setRequired(true)
      )),

  new SlashCommandBuilder()
    .setName("911")
    .setDescription("Configure live EmergencyCalls integration.")
    .addSubcommand((subcommand) => subcommand
      .setName("setup")
      .setDescription("Set the channel used for live 911 calls.")
      .addChannelOption((option) => option
        .setName("channel")
        .setDescription("911 call channel")
        .setRequired(true)
      ))
    .addSubcommand((subcommand) => subcommand
      .setName("status")
      .setDescription("Show 911 integration status.")
    ),

  new SlashCommandBuilder()
    .setName("dispatch")
    .setDescription("Configure AI 911 voice dispatch.")
    .addSubcommand((subcommand) => subcommand
      .setName("setup")
      .setDescription("Set the voice channel used for 911 announcements.")
      .addChannelOption((option) => option
        .setName("channel")
        .setDescription("Dispatch voice channel")
        .setRequired(true)))
    .addSubcommand((subcommand) => subcommand
      .setName("test")
      .setDescription("Speak a test dispatch message.")
      .addStringOption((option) => option
        .setName("text")
        .setDescription("Text to speak")
        .setRequired(true)
        .setMaxLength(500)))
    .addSubcommand((subcommand) => subcommand
      .setName("status")
      .setDescription("Show 911 voice dispatch status.")),

  new SlashCommandBuilder()
    .setName("moderation")
    .setDescription("Moderate server members and channels.")
    .addSubcommand((subcommand) => subcommand
      .setName("kick")
      .setDescription("Kick a member.")
      .addUserOption((option) => option.setName("user").setDescription("Member to kick").setRequired(true))
      .addStringOption((option) => option.setName("reason").setDescription("Kick reason").setMaxLength(500)))
    .addSubcommand((subcommand) => subcommand
      .setName("ban")
      .setDescription("Ban a member.")
      .addUserOption((option) => option.setName("user").setDescription("Member to ban").setRequired(true))
      .addStringOption((option) => option.setName("reason").setDescription("Ban reason").setMaxLength(500))
      .addIntegerOption((option) => option.setName("delete-days").setDescription("Days of messages to delete").setMinValue(0).setMaxValue(7)))
    .addSubcommand((subcommand) => subcommand
      .setName("timeout")
      .setDescription("Timeout a member.")
      .addUserOption((option) => option.setName("user").setDescription("Member to timeout").setRequired(true))
      .addIntegerOption((option) => option.setName("minutes").setDescription("Timeout duration").setRequired(true).setMinValue(1).setMaxValue(40320))
      .addStringOption((option) => option.setName("reason").setDescription("Timeout reason").setMaxLength(500)))
    .addSubcommand((subcommand) => subcommand
      .setName("untimeout")
      .setDescription("Remove a member timeout.")
      .addUserOption((option) => option.setName("user").setDescription("Member to untimeout").setRequired(true))
      .addStringOption((option) => option.setName("reason").setDescription("Reason").setMaxLength(500)))
    .addSubcommand((subcommand) => subcommand
      .setName("purge")
      .setDescription("Bulk delete recent messages.")
      .addIntegerOption((option) => option.setName("amount").setDescription("Number of messages").setRequired(true).setMinValue(1).setMaxValue(100))
      .addUserOption((option) => option.setName("user").setDescription("Only delete messages from this user")))
    .addSubcommand((subcommand) => subcommand
      .setName("warn")
      .setDescription("Warn a member.")
      .addUserOption((option) => option.setName("user").setDescription("Member to warn").setRequired(true))
      .addStringOption((option) => option.setName("reason").setDescription("Warning reason").setRequired(true).setMaxLength(500)))
    .addSubcommand((subcommand) => subcommand
      .setName("slowmode")
      .setDescription("Set channel slowmode.")
      .addIntegerOption((option) => option.setName("seconds").setDescription("Slowmode seconds").setRequired(true).setMinValue(0).setMaxValue(21600)))
    .addSubcommand((subcommand) => subcommand
      .setName("lock")
      .setDescription("Lock this channel for members.")
      .addStringOption((option) => option.setName("reason").setDescription("Lock reason").setMaxLength(500)))
    .addSubcommand((subcommand) => subcommand
      .setName("unlock")
      .setDescription("Unlock this channel for members.")
      .addStringOption((option) => option.setName("reason").setDescription("Unlock reason").setMaxLength(500)))
    .addSubcommand((subcommand) => subcommand
      .setName("userinfo")
      .setDescription("Show member moderation information.")
      .addUserOption((option) => option.setName("user").setDescription("Member to inspect").setRequired(true))),

  new SlashCommandBuilder()
    .setName("admin-player")
    .setDescription("Give an in-game player server admin.")
    .addStringOption((option) => option
      .setName("player")
      .setDescription("Roblox username or in-game player name")
      .setRequired(true)
      .setMaxLength(100)),

  new SlashCommandBuilder()
    .setName("mod-player")
    .setDescription("Give an in-game player server moderator.")
    .addStringOption((option) => option
      .setName("player")
      .setDescription("Roblox username or in-game player name")
      .setRequired(true)
      .setMaxLength(100)),

  new SlashCommandBuilder()
    .setName("message")
    .setDescription("Send a private message to an in-game player.")
    .addStringOption((option) => option
      .setName("player")
      .setDescription("Roblox username or in-game player name")
      .setRequired(true)
      .setMaxLength(100))
    .addStringOption((option) => option
      .setName("text")
      .setDescription("Message to send in-game")
      .setRequired(true)
      .setMaxLength(500)),

  new SlashCommandBuilder()
    .setName("hint")
    .setDescription("Send a server hint in-game.")
    .addStringOption((option) => option
      .setName("text")
      .setDescription("Hint text")
      .setRequired(true)
      .setMaxLength(500)),

  new SlashCommandBuilder()
    .setName("refresh")
    .setDescription("Refresh a community panel.")
    .addStringOption((option) => option
      .setName("panel")
      .setDescription("Panel to refresh")
      .setRequired(true)
      .addChoices(
        { name: "Information", value: "information" },
        { name: "About Us", value: "about" },
        { name: "Sessions", value: "sessions" },
        { name: "Support", value: "support" }
      ))
];

module.exports = commands.map((command) => command.toJSON());
