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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((subcommand) => subcommand
      .setName("setup")
      .setDescription("Post and enable the raid-protection honeypot in a channel.")
      .addChannelOption((option) => option
        .setName("channel")
        .setDescription("Honeypot channel")
        .setRequired(true)
      )),

  new SlashCommandBuilder()
    .setName("refresh")
    .setDescription("Refresh a community panel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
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
