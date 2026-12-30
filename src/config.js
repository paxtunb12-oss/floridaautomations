require("dotenv").config();

const toArray = (value) => String(value || "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

const config = {
  guildId: process.env.GUILD_ID || "",
  clientId: process.env.CLIENT_ID || "",
  token: process.env.DISCORD_TOKEN || "",
  status: process.env.BOT_STATUS || "Serving Florida State Roleplay",
  ticketLogChannelId: process.env.TICKET_LOG_CHANNEL_ID || "",
  panelChannelIds: {
    information: process.env.INFORMATION_CHANNEL_ID || "",
    about: process.env.ABOUT_CHANNEL_ID || "",
    sessions: process.env.SESSIONS_CHANNEL_ID || "",
    support: process.env.SUPPORT_CHANNEL_ID || ""
  },
  welcome: {
    channelId: process.env.WELCOME_CHANNEL_ID || "1573465910197493780",
    informationChannelId: process.env.INFORMATION_CHANNEL_ID || "",
    frontEmojiId: process.env.WELCOME_FRONT_EMOJI_ID || "1587360457365389384",
    peopleEmojiId: process.env.WELCOME_PEOPLE_EMOJI_ID || "1554160299202846791",
    slogan: process.env.WELCOME_SLOGAN || "Realism, Community, Brotherhood"
  },
  raidProtection: {
    channelId: process.env.RAID_CHANNEL_ID || "",
    banner: "raid-honeypot.png",
    emojiId: "1587579978621653012"
  },
  emergency: {
    channelId: process.env["911_CHANNEL_ID"] || "",
    apiKey: process.env.ERLC_API_KEY || ""
  },
  dispatch: {
    voiceChannelId: process.env.DISPATCH_VOICE_CHANNEL_ID || "",
    voice: process.env.EDGE_TTS_VOICE || "en-US-RogerNeural"
  },

  community: {
    name: "Florida State Roleplay",
    location: "Florida",
    foundingDate: "December 28th, 2026",
    primaryColor: 0xf47b20,
    charcoal: 0x252525,
    tan: 0xcbb38a
  },

  ids: {
    ticketCategoryIds: {
      general: "",
      community: "",
      staffReport: ""
    },
    ticketStaffRoleId: "",
    internalAffairsRoleId: "",
    managementRoleIds: [],
    administratorRoleIds: []
  },

  links: {
    robloxGroup: "",
    robloxGame: "",
    discordInvite: "",
    other: []
  },

  headers: {
    information: "fsrp-information.png",
    about: "",
    sessions: "ocrp-sessions.png",
    support: "assistancecsrp.png",
    assistance: "assistancecsrp.png"
  },

  information: {
    emojiId: process.env.INFORMATION_EMOJI_ID || "1554160947013222541",
    introduction: "Welcome to **Florida State Roleplay**! Founded on **December 28th, 2026**, Florida State Roleplay is a Florida-based ERLC community built around an enjoyable, professional, and realistic roleplay experience. We are dedicated to growing an active community where members can take part in organized sessions, interact with departments, attend community events, and build lasting friendships.",
    lEO: "Law enforcement 10-codes, radio signals, department guidelines, and patrol procedures.",
    faq: "Frequently asked questions, community information, server expectations, and common questions and answers.",
    affiliations: "Department divisions, subdivisions, partner communities, and department relationships.",
    links: "Official community links and social media."
  },

  about: {
    mission: "To provide a realistic, welcoming, and professional roleplay environment where every member can take part in engaging Emergency Response: Liberty County scenarios.",
    community: "Florida State Roleplay is a Florida-based community built around teamwork, respect, active engagement, and meaningful friendships.",
    standards: "Members are expected to follow server rules, roleplay realistically, respect all players and staff, and contribute positively to every scene.",
    goals: "Our goals include organized sessions, consistent staff development, strong department operations, meaningful community events, and a welcoming environment for all players."
  },

  sessions: {
    description: "Florida State Roleplay operates on scheduled sessions determined by Management and Ownership. Please wait for official session announcements rather than requesting a session.",
    players: null,
    maximumPlayers: null,
    queue: null,
    staff: null,
    apiKey: process.env.ERLC_API_KEY || "",
    apiStatus: "waiting",
    updatedAt: null
  },

  ticketTypes: {
    general: {
      label: "General Support",
      description: "Questions, concerns, or someone breaking community rules.",
      buttonLabel: "Get Support",
      emojiId: process.env.TICKET_EMOJI_GENERAL || "1554160987924602970",
      categoryId: "",
      roleIds: []
    },
    community: {
      label: "Community Support",
      description: "Shop items, giveaways, roles, or anything that needs senior staff.",
      buttonLabel: "Contact Team",
      emojiId: process.env.TICKET_EMOJI_COMMUNITY || "1554160299202846791",
      categoryId: "",
      roleIds: []
    },
    staffReport: {
      label: "Staff Report",
      description: "Report a staff member to Internal Affairs. Evidence is required.",
      buttonLabel: "Report Staff",
      emojiId: process.env.TICKET_EMOJI_REPORT || "1554160556443832371",
      categoryId: "",
      roleIds: []
    },
    management: { label: "Management Support", description: "Escalations and requests that require management.", buttonLabel: "Contact Management", emojiId: "1554160299202846791", categoryId: "", roleIds: [] },
    department: { label: "Department Support", description: "Department operations, leadership, and internal department concerns.", buttonLabel: "Request Support", emojiId: "", categoryId: "", roleIds: [] },
    staffApplication: { label: "Staff Application", description: "Apply to join the Florida State Roleplay staff team.", buttonLabel: "Apply", emojiId: "", categoryId: "", roleIds: [] },
    partnership: { label: "Partnership Request", description: "Request a community or server partnership.", buttonLabel: "Request Partnership", emojiId: "1581784681358032896", categoryId: "", roleIds: [] },
    playerReport: { label: "Player Report", description: "Report rule violations or serious player behavior.", buttonLabel: "Report Player", emojiId: "", categoryId: "", roleIds: [] },
    business: { label: "Business Inquiry", description: "Professional or business-related questions.", buttonLabel: "Inquire", emojiId: "", categoryId: "", roleIds: [] },
    other: { label: "Other Inquiry", description: "Something that does not fit another ticket category.", buttonLabel: "Open Ticket", emojiId: "", categoryId: "", roleIds: [] }
  },

  ticketAgreement: [
    "You agree to treat all Florida State Roleplay staff members with respect and keep communication civil throughout this ticket.",
    "You agree to remain patient while awaiting a response and refrain from pinging staff members for updates.",
    "Your request is not a ban appeal. Ban appeals must be submitted through the designated ban appeal system and will not be handled in regular support tickets."
  ],

  leadership: {
    director: ["1303570809050107960"],
    deputyDirector: ["1563307523186888715"],
    communityManagers: ["1404916735966056479", "1514130041569542234"],
    staffManagers: ["1077688313886019664", "1030662613346025565"]
  },

  departmentInformation: {}
};

// Environment values supply additional ID/URL overrides without changing source code.
config.ids.ticketCategoryIds.general = process.env.TICKET_CATEGORY_GENERAL || config.ids.ticketCategoryIds.general;
config.ids.ticketCategoryIds.community = process.env.TICKET_CATEGORY_COMMUNITY || config.ids.ticketCategoryIds.community;
config.ids.ticketCategoryIds.staffReport = process.env.TICKET_CATEGORY_STAFF_REPORT || config.ids.ticketCategoryIds.staffReport;
const sharedSupportCategoryId = process.env.SUPPORT_CATEGORY_ID || "";
config.ids.ticketStaffRoleId = process.env.TICKET_STAFF_ROLE_ID || "";
config.ids.internalAffairsRoleId = process.env.INTERNAL_AFFAIRS_ROLE_ID || "";
config.ids.managementRoleIds = toArray(process.env.MANAGEMENT_ROLE_IDS);
config.ids.administratorRoleIds = toArray(process.env.ADMINISTRATOR_ROLE_IDS);
config.links.robloxGroup = process.env.ROBLOX_GROUP_LINK || "";
config.links.robloxGame = process.env.ROBLOX_GAME_LINK || "";
config.links.discordInvite = process.env.DISCORD_INVITE || "";
config.headers.information = process.env.HEADER_INFORMATION_URL || config.headers.information;
config.headers.about = process.env.HEADER_ABOUT_URL || config.headers.about;
config.headers.sessions = process.env.HEADER_SESSIONS_URL || config.headers.sessions;
config.headers.support = process.env.HEADER_SUPPORT_URL || config.headers.support;
config.headers.assistance = process.env.HEADER_ASSISTANCE_URL || config.headers.assistance;

for (const [key, ticketType] of Object.entries(config.ticketTypes)) {
  ticketType.categoryId = config.ids.ticketCategoryIds[key] || sharedSupportCategoryId;
  ticketType.roleIds = key === "staffReport"
    ? ["1445540175341158611"]
    : key === "community"
      ? ["1475565354838392842", "1520724069178277968"]
      : ["1524688682702082159"];
  ticketType.roleIds = [...new Set(ticketType.roleIds.filter(Boolean))];
}

module.exports = config;
