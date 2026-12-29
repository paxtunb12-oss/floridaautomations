const { REST, Routes } = require("discord.js");
const config = require("./config");
const commands = require("./commands");

async function main() {
  if (!config.token) throw new Error("DISCORD_TOKEN is missing.");
  if (!config.clientId) throw new Error("CLIENT_ID is missing.");
  if (!config.guildId) throw new Error("GUILD_ID is missing.");
  const rest = new REST({ version: "10" }).setToken(config.token);
  await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commands });
  console.log(`Registered ${commands.length} slash commands for guild ${config.guildId}.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
