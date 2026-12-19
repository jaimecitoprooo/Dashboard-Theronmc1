const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
  AuditLogEvent,
  ActivityType
} = require('discord.js');

const fs = require('fs');
const path = require('path');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildInvites
  ]
});

// ==========================================
// --- CONFIGURACIÓN DE IDS Y MINECRAFT ---
// ==========================================
const TOKEN = 'MTU4MTY2Mjc1NDc5NDkwMTUxNQ.Gh6nUU.Iv7fa9lKgrNY-3XszHBZXAXdK2FBOa3lhFPbQg';
const STAFF_ROLE_ID = '1415415115439673505';
const MEDIA_MANAGER_ROLE_ID = '1472434299608240345';
const REQUIRED_ROLE_ID = '1543129438022148166';
const SSTEAM_LEAD_ROLE_ID = '1450945730104528969';
const VERIFY_ROLE_ID = '1407389809344774338';
const VERIFY_LOGS_CHANNEL_ID = '1576240244863275190';
const TRANSCRIPT_CHANNEL_ID = '1484728565248430313';
const WELCOME_CHANNEL_ID = '1448132715256873030';
const LOGS_CHANNEL_ID = '1569812805769625751';
const APPLICATION_LOGS_CHANNEL_ID = '1573471903354462359';
const COMMAND_LOGS_CHANNEL_ID = '1573476219448598700';
const SUGGESTIONS_CHANNEL_ID = '1536539759374106665';
const AUTO_BAN_CHANNEL_ID = '1573628071418925077';
const APPEAL_REVIEWER_ID = '1429831649201230057';

const MINECRAFT_SERVER_IP = 'theronmc.us';
const MINECRAFT_SERVER_PORT = 25565;
const MINECRAFT_API_URL = `https://api.mcstatus.io/v2/status/java/${MINECRAFT_SERVER_IP}:${MINECRAFT_SERVER_PORT}`;

// IDs de las categorías de tickets y postulaciones
const CATEGORY_SOPORTE = '1485030254849425529';
const CATEGORY_REPORTES = '1485030953494515944';
const CATEGORY_REVIVE = '1535050174060298360';
const CATEGORY_APELACIONES = '1487970773724561418';
const CATEGORY_MEDIA = '1485031144062980167';
const CATEGORY_TICKET_POSTULACIONES = '1503853720675418282';
const CATEGORY_POSTULACIONES = '1573467331345256448';

const TICKET_CATEGORY_IDS = new Set([
  CATEGORY_SOPORTE,
  CATEGORY_REPORTES,
  CATEGORY_REVIVE,
  CATEGORY_APELACIONES,
  CATEGORY_MEDIA,
  CATEGORY_TICKET_POSTULACIONES
]);

let presenceModeIndex = 0; // 0 = jugadores Minecraft, 1 = tickets abiertos
const PRESENCE_ROTATE_MS = 20_000;

async function getTargetGuildForPresence() {
  if (client.guilds.cache.size === 0) return null;
  return client.guilds.cache.find(g => g.id === '1261717989279928350') || client.guilds.cache.first();
}

async function countOpenTickets(guild) {
  if (!guild) return 0;
  const channels = await guild.channels.fetch().catch(() => guild.channels.cache);
  return channels.filter(
    ch => ch && ch.isTextBased() && TICKET_CATEGORY_IDS.has(ch.parentId)
  ).size;
}

async function fetchMinecraftOnlinePlayers() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(MINECRAFT_API_URL, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) return null;
    const data = await response.json();

    if (data && data.online === true && data.players && typeof data.players.online === 'number') {
      return {
        online: data.players.online,
        max: typeof data.players.max === 'number' ? data.players.max : null
      };
    }

    if (data && data.online === false) {
      return { online: 0, max: null };
    }

    return null;
  } catch (err) {
    console.error('Error consultando jugadores de Minecraft:', err);
    return null;
  }
}

async function updateTicketsPresence(forceMode = null) {
  try {
    if (!client.user) return;
    const currentMode = typeof forceMode === 'number' ? forceMode : presenceModeIndex;

    let activityText;
    if (currentMode === 0) {
      const mcPlayers = await fetchMinecraftOnlinePlayers();
      if (mcPlayers !== null) {
        activityText = `${mcPlayers.online} ${mcPlayers.online === 1 ? 'jugador' : 'jugadores'} en ${MINECRAFT_SERVER_IP}`;
      } else {
        const guild = await getTargetGuildForPresence();
        const openTickets = guild ? await countOpenTickets(guild) : 0;
        activityText = `${openTickets} ${openTickets === 1 ? 'ticket' : 'tickets'}`;
      }
    } else {
      const guild = await getTargetGuildForPresence();
      const openTickets = guild ? await countOpenTickets(guild) : 0;
      activityText = `${openTickets} ${openTickets === 1 ? 'ticket' : 'tickets'}`;
    }

    client.user.setPresence({
      activities: [
        {
          name: activityText,
          type: ActivityType.Watching
        }
      ],
      status: 'online'
    });

    if (typeof forceMode !== 'number') {
      presenceModeIndex = (presenceModeIndex + 1) % 2;
    }
  } catch (err) {
    console.error('Error actualizando presencia:', err);
  }
}

// Preguntas de postulación Staff (sin comillas en el texto)
const STAFF_APPLICATION_QUESTIONS = [
  '¿Cuál es tu Discord ID?',
  '¿Cuál es tu Nick de Minecraft?',
  '¿Cuantos años tienes?',
  '¿Cuánto Tiempo le puedes dedicar al servidor?',
  '¿Eres de Java o Bedrock?',
  '¿Eres premium o no-premium?',
  '¿Eres de celular o computadora?',
  '¿Cuál es tu zona Horaria? (GTM)',
  '¿Sabes hacer SS? (ScreenShare)',
  '¿Cómo harías una SS Básica? (Si tu respuesta en la anterior pregunta fue No déjala en blanco)',
  '¿Que programas utilizarías en una SS? (Por ejemplo: BAM, WinLiveInfo | ¡Estos no cuentan!)',
  'Menciona 5 Hacks Client que no sean (Doomsday, Wurst, y NovoWare).',
  '¿Como encontrarías doomsday en una SS?',
  '¿Como encontrarías algun Mod modificado en una SS y que Programa usarias?',
  '¿Tienes conocimientos de staff? (Si es así menciona en qué servidor fuiste staff, por qué ya no lo eres y qué conocimientos obtuviste)',
  '¿Por qué quieres ser parte del staff team?',
  '¿Qué diferencia hay entre Spam y Flood?',
  '¿Qué harías si un amigo tuyo está incumpliendo las normas dentro del servidor?',
  'Si ves a un usuario insultando a otro de forma constante en el chat global, ¿Cuál sería tu procedimiento?',
  'Menciona 5 comandos de staff, excluyendo: /mute /ban /kick /staff /freeze',
  '¿Por qué deberíamos escogerte a ti y no a otro usuario?',
  '¿Algo más que quieras agregar?'
];

// Preguntas de postulación SS Team (sin *)
const SSTEAM_APPLICATION_QUESTIONS = [
  '¿Cual es tu IGN?',
  '¿Cual es tu Nick/ID de Discord?',
  '¿Cual es tu edad?',
  '¿Cual es tu pais y zona horaria?',
  '¿Has pertenecido a algun otro SS Team? ¿A que rango llegaste? ¿Porque ya no estas?',
  'Selecciona tu plataforma: Java / Bedrock / Otro:',
  '¿Eres usuario premium? (Si / No)',
  '¿Tienes conocimiento de SS? (Si / No)',
  '¿Tienes una PC decente para grabar las SS y evidencias? (Si / No)',
  'Del 1 al 10; ¿Cuanto consideras que es tu nivel de SS? (1, 2, 3, 4, 5, 6, 7, 8, 9, 10)',
  '¿Cuanto tiempo pudes dedicarle al servidor/discord? (1-2h, 2-3h, 3-4h, +4h)',
  'Menciona que programas utilizarias al momento de una ScreenShare, menciona la funcion de cada uno.',
  'Explicame la diferencia entre Ghost Client y Hack Client y como los encontrarias',
  '¿Como encontrarias un .jar?',
  '¿Como encontrarias un .dll?',
  '¿Como detectarias un .exe ejecutado antes de la SS?',
  'Dime 5 comandos de Win+R',
  '¿Como detectarias algun tipo de macros?',
  '¿Como te das cuenta que un usuario te esta grabando la SS?',
  '¿Que harias si un usuario tiene servicios stopped?',
  'Si un usuario te bloquea aplicaciones externas o de windows como por ejempo cmd o system informer ¿que harias?',
  'Si un usuario te bloquea la pagina github u otras ¿como la desbloquearias?',
  '¿Deseas agregar algo mas?'
];

const SSTEAM_OPEN_DESCRIPTION =
  'SS Team Apply | TheronMC\n' +
  '¡Gracias por tu interés en formar parte de nuestro Staff! 🙌\n\n' +
  'Antes de continuar, queremos recordarte que este formulario es un paso fundamental dentro del proceso de selección. Por ello, te pedimos que respondas cada pregunta con total seriedad, responsabilidad y compromiso.\n\n' +
  '📌 Recomendaciones importantes:\n\n' +
  '- Lee con atención cada pregunta antes de responder.\n' +
  '- Mantén una buena ortografía y redacción en todo momento.\n' +
  '- Sé claro, honesto y responsable en tus respuestas.\n' +
  '- No dejes ninguna pregunta sin contestar.\n' +
  '- Recuerda que la paciencia y el respeto son cualidades que valoramos mucho.\n\n' +
  '✅ Requisitos obligatorios para postular:\n\n' +
  '1. Ser activo dentro de la comunidad de Theron Network.\n' +
  '2. Tener más de 15 años.\n' +
  '3. Contar con micrófono funcional.\n' +
  '4. Demostrar respeto, responsabilidad y compañerismo.\n' +
  '5. Tener disponibilidad horaria para cumplir con las tareas del Staff.\n' +
  '6. Poseer cuenta Premium de Minecraft.\n' +
  '7. No contar con sanciones graves en el servidor.\n' +
  '8. Conocer y comprender las normas de Minecraft y Discord.\n' +
  '9. Saber diferenciar correctamente entre tipos de sanciones.\n' +
  '10. Revisar y tener noción de la tienda oficial de Theron Network.\n' +
  '11. No pertenecer a ningún clan activo.\n' +
  '12. No tener Ninguna Sanción dentro del servidor (Baneo)\n\n' +
  '⭐ Requisitos opcionales (suman puntos extra):\n\n' +
  '1. Tener un dispositivo para grabar pruebas o situaciones.\n' +
  '2. Disposición para ayudar y responder dudas de los jugadores.\n' +
  '3. Mantener siempre una actitud proactiva, respetuosa y no conflictiva.\n\n' +
  '💫 Importante:\n\n' +
  'El Staff de Theron Network es la cara visible de nuestra comunidad. Ser parte del equipo significa asumir un compromiso real con los jugadores, ayudando a mantener un ambiente justo, ordenado y divertido.\n\n' +
  'Al enviar este formulario, confirmas que:\n\n' +
  '✔ Cumples con los requisitos mencionados.\n' +
  '✔ Tu postulación es seria y genuina.\n' +
  '✔ Estás dispuesto a colaborar para que Theron Network siga creciendo.';

function getApplicationTypeConfig(appType) {
  if (appType === 'ssteam') {
    return {
      type: 'ssteam',
      label: 'SS TEAM',
      questions: SSTEAM_APPLICATION_QUESTIONS,
      openButtonId: 'open_app_ssteam',
      openTitle: 'SS Team Apply | TheronMC',
      openDescription: SSTEAM_OPEN_DESCRIPTION,
      closedTitle: '🔒 POSTULACIONES SS TEAM CERRADAS',
      closedDescription:
        'Las postulaciones de **SS Team** en **TheronMc Network** se encuentran **CERRADAS** en este momento.\n\n' +
        'Mantente atento a los anuncios para futuras convocatorias.',
      channelPrefix: 'postulacion-ssteam',
      reviewerRoleId: SSTEAM_LEAD_ROLE_ID,
      color: 0x3498DB
    };
  }

  return {
    type: 'staff',
    label: 'STAFF',
    questions: STAFF_APPLICATION_QUESTIONS,
    openButtonId: 'open_app_staff',
    openTitle: '📝 POSTULACIONES A STAFF',
    openDescription:
      '# ¡POSTULACIONES PARA STAFF ABIERTAS! <:trofeo:1502832746970742909>\n' +
      '- Hola  <:pluma:1448130897718018089>   a toda la comunidad de theronmc me complace anunciarles que las postulaciones a staff se encuentran abiertas para todos aquellos que quieran postularse para forma parte del staff! \n\n' +
      'Solo deberán cumplir algunos requisitos para forma parte del equipo de staff:\n\n' +
      ' **REQUISITOS**\n' +
      '> - Ser premium (Importantisimo)\n' +
      '> - Tener minimo 14 años.\n' +
      '> - Tener micrófono.\n' +
      '> - Tener conocimientos sobre SS.\n' +
      '> - Ser respetuoso\n' +
      '> - No haber tenido sanciones dentro del servidor\n' +
      '> - No ser staff de otros servidores\n' +
      '> - Tener buena comunicación\n' +
      '> - Tener excelente ortografía\n' +
      '> - Mostrar Profesionalismo a la hora de postularse como hacer la entrevista\n\n' +
      'Suerte en tu postulación <:md_eagl:1528815029951139860>',
    closedTitle: '🔒 POSTULACIONES STAFF CERRADAS',
    closedDescription:
      'Las postulaciones de **Staff** en **TheronMc Network** se encuentran **CERRADAS** en este momento.\n\n' +
      'Mantente atento a los anuncios para futuras convocatorias.',
    channelPrefix: 'postulacion-staff',
    reviewerRoleId: REQUIRED_ROLE_ID,
    color: 0x5865F2
  };
}

// Postulaciones activas: userId -> { guildId, channelId, appType, step, answers }
const activeApplications = new Map();
// Registro de postulaciones completadas para los botones de staff: appId -> { userId, guildId, channelId, appType, answers }
const completedApplications = new Map();
// Historial por canal de postulación para /postulacion-eliminar: channelId -> { userId, appType, answers }
const channelApplicationData = new Map();
// Paneles de postulaciones (SOLO apertura y cierre manual mediante comandos): `${guildId}:${appType}` -> { channelId, messageId, isOpen }
const applicationPanels = new Map();
// Votos de sugerencias: messageId -> { upvotes: Set<string>, downvotes: Set<string> }
const suggestionVotes = new Map();
// Registros de baneo automático para apelaciones: userId -> { guildId, guildName, reason, bannedAt }
const banAppealRecords = new Map();
// Encuestas activas: messageId -> { guildId, channelId, authorId, authorTag, title, options, votes: Map<userId, optionIndex>, endsAt, timeoutId }
const activePolls = new Map();
// Contadores de voz por servidor: guildId -> { categoryId, totalChannelId, botsChannelId }
const serverCounters = new Map();
// Usuarios AFK: userId -> { reason, since }
const afkUsers = new Map();

// Archivos JSON para estadísticas, sorteos, warns e invites
const STATS_FILE = path.join(__dirname, 'ticket_stats.json');
const MUTES_STATS_FILE = path.join(__dirname, 'mutes_stats.json');
const GIVEAWAYS_FILE = path.join(__dirname, 'giveaways.json');
const WARNS_FILE = path.join(__dirname, 'warns.json');
const INVITES_FILE = path.join(__dirname, 'invites.json');

// Sorteos activos y finalizados: messageId -> giveawayObj
const giveawaysMap = new Map();

// Temporizadores de inactividad en tickets: channelId -> { guildId, ownerId, warn1Timeout, warn2Timeout, closeTimeout }
const ticketInactivityTimers = new Map();
const TICKET_WARN_1_MS = 2 * 60 * 60 * 1000;
const TICKET_WARN_2_MS = 4 * 60 * 60 * 1000;
const TICKET_CLOSE_MS = 5 * 60 * 60 * 1000;

// Control de spam de menciones a usuarios
const userMentionSpam = new Map();
const MENTION_SPAM_LIMIT = 4;
const MENTION_SPAM_WINDOW_MS = 6000;

// ==========================================
// --- SISTEMA DE WARNS ---
// ==========================================
function loadWarnsData() {
  if (!fs.existsSync(WARNS_FILE)) {
    fs.writeFileSync(WARNS_FILE, JSON.stringify({}));
    return {};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(WARNS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveWarnsData(data) {
  fs.writeFileSync(WARNS_FILE, JSON.stringify(data, null, 2));
}

// ==========================================
// --- SISTEMA DE INVITES ---
// ==========================================
// guildId -> Map(inviteCode -> { uses, inviterId })
const guildInvitesCache = new Map();

function loadInvitesData() {
  if (!fs.existsSync(INVITES_FILE)) {
    fs.writeFileSync(INVITES_FILE, JSON.stringify({}));
    return {};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(INVITES_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveInvitesData(data) {
  fs.writeFileSync(INVITES_FILE, JSON.stringify(data, null, 2));
}

async function cacheGuildInvites(guild) {
  try {
    const invites = await guild.invites.fetch().catch(() => null);
    if (!invites) return;
    const map = new Map();
    invites.forEach(inv => {
      map.set(inv.code, {
        uses: inv.uses || 0,
        inviterId: inv.inviter?.id || null
      });
    });
    guildInvitesCache.set(guild.id, map);
  } catch (err) {
    console.error(`Error cacheando invites en ${guild.name}:`, err);
  }
}

function recordInviteUsage(guildId, inviterId, invitedUserId) {
  if (!inviterId) return;
  const data = loadInvitesData();
  if (!data[guildId]) data[guildId] = {};
  if (!data[guildId][inviterId]) {
    data[guildId][inviterId] = { total: 0, invitedUsers: [] };
  }
  data[guildId][inviterId].total += 1;
  data[guildId][inviterId].invitedUsers.push({
    userId: invitedUserId,
    joinedAt: Date.now()
  });
  if (data[guildId][inviterId].invitedUsers.length > 50) {
    data[guildId][inviterId].invitedUsers = data[guildId][inviterId].invitedUsers.slice(-50);
  }
  saveInvitesData(data);
}

// ==========================================
// --- SISTEMA ANTIRAID ---
// ==========================================
const ANTIRAID_JOIN_LIMIT = 6;
const ANTIRAID_WINDOW_MS = 10_000;
const ANTIRAID_ALERT_DURATION_MS = 2 * 60 * 1000;

// guildId -> number[] (timestamps de entradas recientes)
const recentJoinsByGuild = new Map();
// guildId -> timestamp hasta cuándo está activo el modo antiraid
const antiraidActiveUntil = new Map();

function isAntiraidActive(guildId) {
  const until = antiraidActiveUntil.get(guildId) || 0;
  if (Date.now() < until) return true;
  if (until > 0) antiraidActiveUntil.delete(guildId);
  return false;
}

function loadJsonFile(filePath) {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify({ semanal: {}, mensual: {} }));
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!data.semanal) return { semanal: data, mensual: {} };
    return data;
  } catch (e) {
    return { semanal: {}, mensual: {} };
  }
}

function saveJsonFile(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function loadGiveawaysFromDisk() {
  if (!fs.existsSync(GIVEAWAYS_FILE)) {
    fs.writeFileSync(GIVEAWAYS_FILE, JSON.stringify([]));
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(GIVEAWAYS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveGiveawaysToDisk() {
  const serialized = Array.from(giveawaysMap.values()).map(g => ({
    messageId: g.messageId,
    channelId: g.channelId,
    guildId: g.guildId,
    hostId: g.hostId,
    prize: g.prize,
    winnersCount: g.winnersCount,
    endsAt: g.endsAt,
    ended: Boolean(g.ended),
    participants: Array.isArray(g.participants) ? g.participants : [],
    winners: Array.isArray(g.winners) ? g.winners : []
  }));
  fs.writeFileSync(GIVEAWAYS_FILE, JSON.stringify(serialized, null, 2));
}

function pickRandomWinners(participants, count) {
  const pool = [...new Set(participants)];
  const chosen = [];
  while (pool.length > 0 && chosen.length < count) {
    const idx = Math.floor(Math.random() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

function buildGiveawayEmbed(giveaway) {
  const participantsCount = Array.isArray(giveaway.participants) ? giveaway.participants.length : 0;
  const endsUnix = Math.floor(giveaway.endsAt / 1000);

  if (!giveaway.ended) {
    return new EmbedBuilder()
      .setTitle(`🎉 SORTEO: ${giveaway.prize}`)
      .setDescription(
        `¡Pulsa el botón **Participar** para entrar al sorteo!\n\n` +
        `🎁 **Premio:** **${giveaway.prize}**\n` +
        `🏆 **Ganadores:** **${giveaway.winnersCount}**\n` +
        `👥 **Participantes:** **${participantsCount}**\n` +
        `⏳ **Finaliza:** <t:${endsUnix}:R> (<t:${endsUnix}:f>)\n` +
        `👑 **Organizado por:** <@${giveaway.hostId}>`
      )
      .setColor(0xFF73FA)
      .setFooter({ text: 'TheronMc Network • Sistema de Sorteos' })
      .setTimestamp(giveaway.endsAt);
  }

  const winnersText = Array.isArray(giveaway.winners) && giveaway.winners.length > 0
    ? giveaway.winners.map(id => `<@${id}>`).join(', ')
    : '*Sin participantes válidos*';

  return new EmbedBuilder()
    .setTitle(`🎊 SORTEO FINALIZADO: ${giveaway.prize}`)
    .setDescription(
      `El sorteo ha terminado.\n\n` +
      `🎁 **Premio:** **${giveaway.prize}**\n` +
      `🏆 **Ganador(es):** ${winnersText}\n` +
      `👥 **Total de participantes:** **${participantsCount}**\n` +
      `👑 **Organizado por:** <@${giveaway.hostId}>`
    )
    .setColor(0x57F287)
    .setFooter({ text: 'TheronMc Network • Sorteo Finalizado' })
    .setTimestamp();
}

function buildGiveawayButtons(giveaway) {
  const count = Array.isArray(giveaway.participants) ? giveaway.participants.length : 0;
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`giveaway_enter:${giveaway.messageId}`)
      .setLabel(giveaway.ended ? 'Sorteo finalizado' : `Participar (${count})`)
      .setStyle(giveaway.ended ? ButtonStyle.Secondary : ButtonStyle.Success)
      .setEmoji('🎉')
      .setDisabled(Boolean(giveaway.ended))
  );
}

async function finishGiveaway(messageId, forceWinners = null) {
  const giveaway = giveawaysMap.get(messageId);
  if (!giveaway) return null;

  if (giveaway.timeoutId) {
    clearTimeout(giveaway.timeoutId);
    giveaway.timeoutId = null;
  }

  giveaway.ended = true;
  giveaway.winners = Array.isArray(forceWinners)
    ? forceWinners
    : pickRandomWinners(giveaway.participants || [], giveaway.winnersCount);

  saveGiveawaysToDisk();

  try {
    const guild = await client.guilds.fetch(giveaway.guildId).catch(() => null);
    const channel = guild ? await guild.channels.fetch(giveaway.channelId).catch(() => null) : null;
    const msg = channel ? await channel.messages.fetch(giveaway.messageId).catch(() => null) : null;

    if (msg) {
      await msg.edit({
        embeds: [buildGiveawayEmbed(giveaway)],
        components: [buildGiveawayButtons(giveaway)]
      }).catch(() => {});
    }

    if (channel && channel.isTextBased()) {
      if (giveaway.winners.length > 0) {
        const mentions = giveaway.winners.map(id => `<@${id}>`).join(', ');
        await channel.send({
          content: `🎉 ¡Felicidades ${mentions}! Han ganado **${giveaway.prize}** en el sorteo.`
        }).catch(() => {});

        for (const winnerId of giveaway.winners) {
          await safeSendDM(winnerId, {
            content: `🎉 ¡Felicidades! Has ganado **${giveaway.prize}** en el sorteo de **${guild?.name || 'TheronMc Network'}**.`
          }, guild);
        }
      } else {
        await channel.send({
          content: `⚠️ El sorteo de **${giveaway.prize}** ha finalizado sin participantes.`
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.error('Error al finalizar sorteo:', err);
  }

  return giveaway;
}

function scheduleGiveawayTimer(giveaway) {
  if (giveaway.timeoutId) {
    clearTimeout(giveaway.timeoutId);
    giveaway.timeoutId = null;
  }
  if (giveaway.ended) return;

  const remainingMs = Math.max(0, giveaway.endsAt - Date.now());
  giveaway.timeoutId = setTimeout(() => {
    finishGiveaway(giveaway.messageId);
  }, remainingMs);
}

// ==========================================
// --- INACTIVIDAD AUTOMÁTICA EN TICKETS ---
// ==========================================

function clearTicketInactivityTimers(channelId) {
  const entry = ticketInactivityTimers.get(channelId);
  if (!entry) return;
  if (entry.warn1Timeout) clearTimeout(entry.warn1Timeout);
  if (entry.warn2Timeout) clearTimeout(entry.warn2Timeout);
  if (entry.closeTimeout) clearTimeout(entry.closeTimeout);
  ticketInactivityTimers.delete(channelId);
}

async function closeInactiveTicket(guildId, channelId, ownerId) {
  clearTicketInactivityTimers(channelId);

  const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return;

  const channel = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
  if (!channel) return;

  await channel.send({
    content: `🔒 <@${ownerId}> Han pasado **5 horas** sin respuesta en este ticket. Cerrando y guardando transcripción...`
  }).catch(() => {});

  try {
    const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    const sortedMessages = messages ? Array.from(messages.values()).reverse() : [];

    let transcriptContent = `=== TRANSCRIPCIÓN DEL TICKET (CIERRE AUTOMÁTICO 5H): ${channel.name} ===\n\n`;
    sortedMessages.forEach(m => {
      transcriptContent += `[${new Date(m.createdTimestamp).toLocaleString()}] ${m.author.tag}: ${m.content}\n`;
    });

    const buffer = Buffer.from(transcriptContent, 'utf-8');
    const attachment = new AttachmentBuilder(buffer, { name: `transcripcion-${channel.name}.txt` });
    const dmAttachment = new AttachmentBuilder(Buffer.from(transcriptContent, 'utf-8'), { name: `transcripcion-${channel.name}.txt` });

    const ownerUser = await resolveTargetUser(ownerId, guild);
    const ownerTag = ownerUser ? ownerUser.tag : ownerId;

    const transcriptChannel = guild.channels.cache.get(TRANSCRIPT_CHANNEL_ID)
      || await guild.channels.fetch(TRANSCRIPT_CHANNEL_ID).catch(() => null);

    if (transcriptChannel && transcriptChannel.isTextBased()) {
      const logEmbed = new EmbedBuilder()
        .setTitle('📁 Resumen de Ticket Cerrado (Inactividad 5h)')
        .setColor(0xED4245)
        .addFields(
          { name: '📌 Canal', value: channel.name, inline: true },
          { name: '👤 Propietario del ticket', value: ownerTag, inline: true },
          { name: '🤖 Cerrado por', value: 'Sistema Automático (5h sin respuesta)', inline: true },
          { name: '💬 Mensajes enviados', value: `${sortedMessages.length}`, inline: true }
        )
        .setTimestamp();

      await transcriptChannel.send({ embeds: [logEmbed], files: [attachment] }).catch(() => {});
    }

    if (ownerUser) {
      await safeSendDM(ownerUser, {
        content: `📁 Tu ticket **#${channel.name}** en **${guild.name}** ha sido cerrado automáticamente por inactividad (5h). Aquí tienes la transcripción:`,
        files: [dmAttachment]
      }, guild);
    }
  } catch (err) {
    console.error('Error al generar transcripción por inactividad de 5h:', err);
  }

  setTimeout(() => {
    channel.delete('Cierre automático por 5h de inactividad del creador del ticket').catch(() => {});
  }, 3000);
}

function startOrResetTicketInactivity(guildId, channelId, ownerId) {
  if (!guildId || !channelId || !ownerId) return;
  const guildCheck = client.guilds.cache.get(guildId);
  const chCheck = guildCheck ? guildCheck.channels.cache.get(channelId) : null;
  if (chCheck && (chCheck.parentId === CATEGORY_POSTULACIONES || (chCheck.name && chCheck.name.startsWith('postulacion-')))) {
    return;
  }
  clearTicketInactivityTimers(channelId);

  const warn1Timeout = setTimeout(async () => {
    const entry = ticketInactivityTimers.get(channelId);
    if (!entry) return;
    const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
    const channel = guild ? (guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null)) : null;
    if (channel && channel.isTextBased()) {
      await channel.send({
        content: `⏳ <@${ownerId}> **Aviso 1/2:** Llevas **2 horas** sin contestar en este ticket. Si no respondes, recibirás un segundo aviso en 2 horas y el ticket se cerrará a las **5 horas**.`
      }).catch(() => {});
    }
  }, TICKET_WARN_1_MS);

  const warn2Timeout = setTimeout(async () => {
    const entry = ticketInactivityTimers.get(channelId);
    if (!entry) return;
    const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
    const channel = guild ? (guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null)) : null;
    if (channel && channel.isTextBased()) {
      await channel.send({
        content: `⚠️ <@${ownerId}> **Aviso 2/2:** Han pasado **2 horas** desde el primer aviso (**4 horas** sin respuesta). Tu ticket se cerrará automáticamente en **1 hora** (a la hora 5) si no contestas.`
      }).catch(() => {});
    }
  }, TICKET_WARN_2_MS);

  const closeTimeout = setTimeout(() => {
    closeInactiveTicket(guildId, channelId, ownerId);
  }, TICKET_CLOSE_MS);

  ticketInactivityTimers.set(channelId, {
    guildId,
    ownerId,
    warn1Timeout,
    warn2Timeout,
    closeTimeout
  });
}

function normalizeDMContent(payload) {
  if (typeof payload === 'string') {
    return { content: payload };
  }
  return { ...payload };
}

async function resolveTargetUser(userOrId, guild = null) {
  if (!userOrId) return null;

  if (typeof userOrId === 'object') {
    if (userOrId.user) return userOrId.user;
    if (userOrId.id) {
      return await client.users.fetch(userOrId.id, { force: true }).catch(() => userOrId);
    }
    return null;
  }

  const cleanId = String(userOrId).trim().replace(/^[<@!]+|[>]+$/g, '');
  if (!/^\d{15,22}$/.test(cleanId)) return null;

  let user = await client.users.fetch(cleanId, { force: true }).catch(() => null);
  if (!user && guild) {
    const member = await guild.members.fetch(cleanId).catch(() => null);
    if (member?.user) user = member.user;
  }
  return user;
}

async function safeSendDM(userOrId, payload, guild = null) {
  const uid = typeof userOrId === 'string'
    ? String(userOrId).trim().replace(/^[<@!]+|[>]+$/g, '')
    : (userOrId?.user?.id || userOrId?.id || 'desconocido');

  try {
    const user = await resolveTargetUser(userOrId, guild);
    if (!user) {
      return { ok: false, error: new Error('Usuario no encontrado') };
    }

    if (user.bot) {
      return { ok: false, error: new Error('No se pueden enviar mensajes directos a bots') };
    }

    const dmChannel = await user.createDM(true);
    const messagePayload = normalizeDMContent(payload);
    await dmChannel.send(messagePayload);
    return { ok: true, user };
  } catch (error) {
    console.error(`[DM Error] No se pudo enviar MD a ${uid}:`, error?.code || error?.message || error);
    return { ok: false, error };
  }
}

async function getGuildCounts(guild) {
  await guild.members.fetch().catch(() => {});
  const totalMembers = guild.memberCount;
  const botsCount = guild.members.cache.filter(m => m.user.bot).size;
  return { totalMembers, botsCount };
}

async function updateServerCounters(guild) {
  const counterInfo = serverCounters.get(guild.id);
  if (!counterInfo) return;

  const { totalMembers, botsCount } = await getGuildCounts(guild);

  if (counterInfo.totalChannelId) {
    const totalChannel = guild.channels.cache.get(counterInfo.totalChannelId)
      || await guild.channels.fetch(counterInfo.totalChannelId).catch(() => null);
    if (totalChannel) {
      await totalChannel.setName(`👥 Miembros: ${totalMembers.toLocaleString()}`).catch(() => {});
    }
  }

  if (counterInfo.botsChannelId) {
    const botsChannel = guild.channels.cache.get(counterInfo.botsChannelId)
      || await guild.channels.fetch(counterInfo.botsChannelId).catch(() => null);
    if (botsChannel) {
      await botsChannel.setName(`🤖 Bots: ${botsCount.toLocaleString()}`).catch(() => {});
    }
  }
}

// Lista de palabras prohibidas / insultos
const INSULTOS = ['tonto', 'estupido', 'imbecil', 'idiota', 'puta', 'mierda', 'gilipollas', 'cabron', 'puto'];

function parseDuration(durationStr) {
  const match = durationStr.match(/^(\d+)([smhd])$/i);
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  if (value <= 0) return null;
  if (unit === 's') return value * 1000;
  if (unit === 'm') return value * 60 * 1000;
  if (unit === 'h') return value * 60 * 60 * 1000;
  if (unit === 'd') return value * 24 * 60 * 60 * 1000;
  return null;
}

function parsePollDuration(durationStr) {
  const cleaned = String(durationStr || '').trim().toLowerCase();
  const match = cleaned.match(/^(\d+)\s*(s|m|h|d)$/);
  if (!match) return null;

  const value = parseInt(match[1], 10);
  const unit = match[2];
  if (value <= 0) return null;

  let ms = 0;
  if (unit === 's') ms = value * 1000;
  if (unit === 'm') ms = value * 60 * 1000;
  if (unit === 'h') ms = value * 60 * 60 * 1000;
  if (unit === 'd') ms = value * 24 * 60 * 60 * 1000;

  const maxMs = 7 * 24 * 60 * 60 * 1000;
  if (ms > maxMs) return null;

  return ms;
}

function buildPollEmbed(pollData, finished = false) {
  const counts = new Array(pollData.options.length).fill(0);
  for (const choiceIdx of pollData.votes.values()) {
    if (counts[choiceIdx] !== undefined) counts[choiceIdx] += 1;
  }

  const totalVotes = pollData.votes.size;
  const maxVotes = Math.max(0, ...counts);

  const optionsText = pollData.options.map((opt, idx) => {
    const votesForOpt = counts[idx];
    const pct = totalVotes > 0 ? Math.round((votesForOpt / totalVotes) * 100) : 0;
    const filledBlocks = Math.round((pct / 100) * 10);
    const bar = '█'.repeat(filledBlocks) + '░'.repeat(10 - filledBlocks);
    const winnerTag = finished && totalVotes > 0 && votesForOpt === maxVotes ? ' 🏆' : '';
    return `**${idx + 1}. ${opt}**${winnerTag}\n\`${bar}\` **${votesForOpt}** (${pct}%)`;
  }).join('\n\n');

  const endsTimestamp = Math.floor(pollData.endsAt / 1000);
  const statusLine = finished
    ? `🔒 **Encuesta finalizada** • Total de votos: **${totalVotes}**`
    : `⏳ Finaliza <t:${endsTimestamp}:R> (<t:${endsTimestamp}:t>) • Total de votos: **${totalVotes}**`;

  return new EmbedBuilder()
    .setTitle(`📊 ${pollData.title}`)
    .setDescription(`${statusLine}\n\n${optionsText}`)
    .setColor(finished ? 0x57F287 : 0x5865F2)
    .setFooter({ text: `Creada por ${pollData.authorTag} • TheronMc Network` })
    .setTimestamp(finished ? Date.now() : pollData.endsAt);
}

function buildPollComponents(pollMessageId, optionsCount, disabled = false) {
  const rows = [];
  for (let i = 0; i < optionsCount; i += 5) {
    const row = new ActionRowBuilder();
    const slice = optionsCount - i >= 5 ? 5 : optionsCount - i;
    for (let j = 0; j < slice; j++) {
      const idx = i + j;
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`poll_vote:${pollMessageId}:${idx}`)
          .setLabel(`${idx + 1}`)
          .setStyle(disabled ? ButtonStyle.Secondary : ButtonStyle.Primary)
          .setDisabled(disabled)
      );
    }
    rows.push(row);
  }
  return rows;
}

async function finalizePoll(pollMessageId) {
  const pollData = activePolls.get(pollMessageId);
  if (!pollData) return;

  if (pollData.timeoutId) {
    clearTimeout(pollData.timeoutId);
  }
  activePolls.delete(pollMessageId);

  try {
    const guild = await client.guilds.fetch(pollData.guildId).catch(() => null);
    const channel = guild ? await guild.channels.fetch(pollData.channelId).catch(() => null) : null;
    const message = channel ? await channel.messages.fetch(pollMessageId).catch(() => null) : null;

    if (message) {
      const finalEmbed = buildPollEmbed(pollData, true);
      const disabledRows = buildPollComponents(pollMessageId, pollData.options.length, true);
      await message.edit({ embeds: [finalEmbed], components: disabledRows }).catch(() => {});
    }
  } catch (err) {
    console.error('Error al finalizar encuesta:', err);
  }
}

function buildOpenApplicationPanelEmbed(appType = 'staff') {
  const cfg = getApplicationTypeConfig(appType);
  return new EmbedBuilder()
    .setTitle(cfg.openTitle)
    .setDescription(cfg.openDescription)
    .setColor(cfg.color)
    .setFooter({ text: `TheronMc Network • Postulaciones ${cfg.label} Abiertas` });
}

function buildOpenApplicationPanelRow(appType = 'staff') {
  const cfg = getApplicationTypeConfig(appType);
  const applyButton = new ButtonBuilder()
    .setCustomId(cfg.openButtonId)
    .setLabel(appType === 'ssteam' ? 'Postularse a SS Team' : 'Postularse a Staff')
    .setStyle(ButtonStyle.Primary)
    .setEmoji(appType === 'ssteam' ? '🛡️' : '✍️');

  return new ActionRowBuilder().addComponents(applyButton);
}

function buildApplicationSummaryEmbed(applicantUser, answers, appType = 'staff') {
  const cfg = getApplicationTypeConfig(appType);
  const lines = cfg.questions.map((question, idx) => {
    const rawAnswer = (answers[idx] ?? '').trim();
    const displayAnswer = rawAnswer.length > 0 ? rawAnswer : '*Sin respuesta*';
    const safeQuestion = question.length > 140 ? `${question.slice(0, 137)}...` : question;
    const safeAnswer = displayAnswer.length > 350 ? `${displayAnswer.slice(0, 347)}...` : displayAnswer;
    return `**${idx + 1}. ${safeQuestion}**\n> ${safeAnswer}`;
  });

  const description = lines.join('\n\n');
  return new EmbedBuilder()
    .setTitle(`📋 Postulación ${cfg.label} Completada`)
    .setAuthor({
      name: `${applicantUser.tag} (${applicantUser.id})`,
      iconURL: applicantUser.displayAvatarURL({ dynamic: true })
    })
    .setDescription(description.length > 4090 ? `${description.slice(0, 4087)}...` : description)
    .setColor(cfg.color)
    .setFooter({ text: 'Revisa las respuestas y usa los botones para aceptar o rechazar.' })
    .setTimestamp();
}

function buildSuggestionEmbed({ author, suggestionText, upCount = 0, downCount = 0, status = '⏳ Pendiente', color = 0x5865F2, staffNote = null }) {
  const embed = new EmbedBuilder()
    .setTitle('💡 Nueva Sugerencia')
    .setAuthor({
      name: author.tag,
      iconURL: author.displayAvatarURL({ dynamic: true })
    })
    .setDescription(`> ${suggestionText}`)
    .setColor(color)
    .addFields(
      { name: '👍 A favor', value: `**${upCount}**`, inline: true },
      { name: '👎 En contra', value: `**${downCount}**`, inline: true },
      { name: '📌 Estado', value: `**${status}**`, inline: true }
    )
    .setFooter({ text: `ID del autor: ${author.id} • TheronMc Network` })
    .setTimestamp();

  if (staffNote) {
    embed.addFields({ name: '🛡️ Respuesta del Staff', value: staffNote, inline: false });
  }

  return embed;
}

function buildSuggestionButtons(upCount = 0, downCount = 0, disabled = false) {
  const upvoteBtn = new ButtonBuilder()
    .setCustomId('sug_up')
    .setLabel(`${upCount}`)
    .setEmoji('👍')
    .setStyle(ButtonStyle.Success)
    .setDisabled(disabled);

  const downvoteBtn = new ButtonBuilder()
    .setCustomId('sug_down')
    .setLabel(`${downCount}`)
    .setEmoji('👎')
    .setStyle(ButtonStyle.Danger)
    .setDisabled(disabled);

  const manageBtn = new ButtonBuilder()
    .setCustomId('sug_manage')
    .setLabel('Responder')
    .setEmoji('🛠️')
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(disabled);

  return new ActionRowBuilder().addComponents(upvoteBtn, downvoteBtn, manageBtn);
}

function formatCommandInvocation(interaction) {
  const subcommand = interaction.options.getSubcommand(false);
  const optionParts = [];

  for (const opt of interaction.options.data || []) {
    if (opt.type === 1 || opt.type === 2) {
      for (const subOpt of opt.options || []) {
        optionParts.push(`${subOpt.name}: ${subOpt.value}`);
      }
    } else {
      optionParts.push(`${opt.name}: ${opt.value}`);
    }
  }

  const cmdText = subcommand
    ? `/${interaction.commandName} ${subcommand}`
    : `/${interaction.commandName}`;

  return optionParts.length > 0
    ? `\`${cmdText}\` (${optionParts.join(', ')})`
    : `\`${cmdText}\``;
}

async function logCommandUsage(interaction) {
  if (!interaction.guild) return;
  const cmdLogChannel = interaction.guild.channels.cache.get(COMMAND_LOGS_CHANNEL_ID)
    || await interaction.guild.channels.fetch(COMMAND_LOGS_CHANNEL_ID).catch(() => null);
  if (!cmdLogChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('⌨️ Comando Utilizado')
    .setColor(0x5865F2)
    .addFields(
      { name: '👤 Usuario', value: `${interaction.user} (\`${interaction.user.tag}\`)`, inline: true },
      { name: '📍 Canal', value: interaction.channel ? `${interaction.channel}` : 'Desconocido', inline: true },
      { name: '🛠️ Comando', value: formatCommandInvocation(interaction), inline: false }
    )
    .setTimestamp();

  await cmdLogChannel.send({ embeds: [embed] }).catch(() => {});
}

// Registro de los comandos Slash
const commands = [
  new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Añade una advertencia (warn) a un usuario.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuario a advertir')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('razon')
        .setDescription('Motivo de la advertencia')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('unwarn')
    .setDescription('Elimina una advertencia (warn) de un usuario.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuario al que quitar la warn')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('id')
        .setDescription('ID de la warn (opcional; si lo omites, quita la última)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('warns')
    .setDescription('Consulta las advertencias (warns) de un usuario o las tuyas.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuario a consultar (opcional)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('invites')
    .setDescription('Muestra a cuántas personas has invitado o consultó las de otro usuario.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuario del que quieres ver sus invitaciones (opcional)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('sorteo-crear')
    .setDescription('Crea un sorteo interactivo con duración y número de ganadores.')
    .addStringOption(option =>
      option
        .setName('premio')
        .setDescription('Premio del sorteo')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('tiempo')
        .setDescription('Duración del sorteo (ej: 30s, 10m, 2h, 1d)')
        .setRequired(true)
    )
    .addIntegerOption(option =>
      option
        .setName('ganadores')
        .setDescription('Cantidad de ganadores (por defecto 1)')
        .setMinValue(1)
        .setMaxValue(20)
        .setRequired(false)
    )
    .addChannelOption(option =>
      option
        .setName('canal')
        .setDescription('Canal donde publicar el sorteo (por defecto el actual)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('sorteo-terminar')
    .setDescription('Finaliza un sorteo activo y elige ganador(es).')
    .addStringOption(option =>
      option
        .setName('mensaje_id')
        .setDescription('ID del mensaje del sorteo (opcional si lo usas en el canal del sorteo)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('sorteo-reroll')
    .setDescription('Vuelve a sortear ganador(es) para un sorteo finalizado.')
    .addStringOption(option =>
      option
        .setName('mensaje_id')
        .setDescription('ID del mensaje del sorteo finalizado')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('sorteo-listar')
    .setDescription('Muestra los sorteos activos en el servidor.'),

  new SlashCommandBuilder()
    .setName('video')
    .setDescription('Anuncia un nuevo vídeo indicando tag y enlace.')
    .addStringOption(option =>
      option
        .setName('tag')
        .setDescription('Rol o mención para el anuncio (sin @everyone)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('enlace')
        .setDescription('Enlace del vídeo (https://...)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('titulo')
        .setDescription('Título o descripción corta del vídeo (opcional)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('directo')
    .setDescription('Anuncia un directo en curso indicando tag y enlace.')
    .addStringOption(option =>
      option
        .setName('tag')
        .setDescription('Rol o mención para el anuncio (sin @everyone)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('enlace')
        .setDescription('Enlace del directo (https://...)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('titulo')
        .setDescription('Título o juego del directo (opcional)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('emoji_add')
    .setDescription('Añade un emoji al servidor indicando su nombre y el emoji o enlace de imagen.')
    .addStringOption(option =>
      option
        .setName('nombre')
        .setDescription('Nombre para el nuevo emoji (2-32 caracteres)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('emoji')
        .setDescription('Emoji personalizado (<:nombre:id> / <a:nombre:id>) o URL de imagen')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('setup-contadores')
    .setDescription('Crea arriba del todo una categoría y canales de voz con el total de miembros y bots.'),

  new SlashCommandBuilder()
    .setName('panel-verificacion')
    .setDescription('Envía el panel de verificación con botón para recibir el rol de verificado.'),

  new SlashCommandBuilder()
    .setName('sugerencia')
    .setDescription('Envía una sugerencia para el servidor.')
    .addStringOption(option =>
      option
        .setName('texto')
        .setDescription('Escribe tu sugerencia')
        .setRequired(true)
    ),

  (() => {
    const cmd = new SlashCommandBuilder()
      .setName('encuesta-crear')
      .setDescription('Crea una encuesta con título, de 1 a 20 opciones y duración.')
      .addStringOption(option =>
        option
          .setName('titulo')
          .setDescription('Título o pregunta de la encuesta')
          .setRequired(true)
      )
      .addStringOption(option =>
        option
          .setName('tiempo')
          .setDescription('Duración (ej: 30s, 10m, 2h, 1d)')
          .setRequired(true)
      )
      .addStringOption(option =>
        option
          .setName('opcion1')
          .setDescription('Opción 1 (obligatoria)')
          .setRequired(true)
      );

    for (let i = 2; i <= 20; i++) {
      cmd.addStringOption(option =>
        option
          .setName(`opcion${i}`)
          .setDescription(`Opción ${i} (opcional)`)
          .setRequired(false)
      );
    }

    return cmd;
  })(),

  new SlashCommandBuilder()
    .setName('encuesta-cerrar')
    .setDescription('Cierra una encuesta activa y muestra los resultados finales.')
    .addStringOption(option =>
      option
        .setName('mensaje_id')
        .setDescription('ID del mensaje de la encuesta (opcional si la usas en el mismo canal)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Muestra el panel para abrir tickets de soporte.'),

  new SlashCommandBuilder()
    .setName('postulaciones_staff-abrir')
    .setDescription('Abre el panel para que los usuarios puedan postularse a Staff.'),

  new SlashCommandBuilder()
    .setName('postulaciones_ssteam-abrir')
    .setDescription('Abre el panel para que los usuarios puedan postularse a SS Team.'),

  new SlashCommandBuilder()
    .setName('postulacoones-abrir')
    .setDescription('Abre el panel para que los usuarios puedan postularse a Staff.'),

  new SlashCommandBuilder()
    .setName('postulaciones_staff-cerrar')
    .setDescription('Cierra el panel de postulaciones de Staff y actualiza el mensaje.'),

  new SlashCommandBuilder()
    .setName('postulaciones_ssteam-cerrar')
    .setDescription('Cierra el panel de postulaciones de SS Team y actualiza el mensaje.'),

  new SlashCommandBuilder()
    .setName('postulacion-eliminar')
    .setDescription('Elimina el canal de postulación actual y envía el log.'),

  new SlashCommandBuilder()
    .setName('ticket_rename')
    .setDescription('Renombra el ticket actual.')
    .addStringOption(option =>
      option
        .setName('nombre')
        .setDescription('El nuevo nombre que le quieres dar al canal')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('ticket_add')
    .setDescription('Añade a un usuario al ticket actual.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('El usuario que quieres añadir al ticket')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('ticket_move')
    .setDescription('Mueve el ticket actual a otra categoría.')
    .addStringOption(option =>
      option
        .setName('categoria')
        .setDescription('Selecciona la categoría de destino')
        .setRequired(true)
        .addChoices(
          { name: 'Soporte', value: CATEGORY_SOPORTE },
          { name: 'Reportes', value: CATEGORY_REPORTES },
          { name: 'Revives', value: CATEGORY_REVIVE },
          { name: 'Apelaciones', value: CATEGORY_APELACIONES },
          { name: 'Media', value: CATEGORY_MEDIA },
          { name: 'Postulaciones', value: CATEGORY_TICKET_POSTULACIONES }
        )
    ),

  new SlashCommandBuilder()
    .setName('top_semanal')
    .setDescription('Muestra el top semanal de tickets reclamados por el staff.'),

  new SlashCommandBuilder()
    .setName('top_mutes')
    .setDescription('Muestra el top de mutes realizados por el staff.'),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Muestra el top 10 general de mutes y tickets en un mismo cuadro.')
    .addStringOption(option =>
      option
        .setName('periodo')
        .setDescription('Selecciona el periodo semanal o mensual')
        .setRequired(true)
        .addChoices(
          { name: 'Semanal', value: 'semanal' },
          { name: 'Mensual', value: 'mensual' }
        )
    ),

  new SlashCommandBuilder()
    .setName('reinicio')
    .setDescription('Reinicia los contadores de mutes o tickets.')
    .addStringOption(option =>
      option
        .setName('tipo')
        .setDescription('Elige Mutes o Tickets')
        .setRequired(true)
        .addChoices(
          { name: 'Mutes', value: 'mutes' },
          { name: 'Tickets', value: 'tickets' }
        )
    )
    .addStringOption(option =>
      option
        .setName('periodo')
        .setDescription('Elige Top mensual o Top semanal')
        .setRequired(true)
        .addChoices(
          { name: 'Semanal', value: 'semanal' },
          { name: 'Mensual', value: 'mensual' }
        )
    ),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Banea a un usuario del servidor.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuario a banear')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('razon')
        .setDescription('Razón del baneo')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('unban')
    .setDescription('Quita el baneo a un usuario mediante su ID.')
    .addStringOption(option =>
      option
        .setName('userid')
        .setDescription('ID del usuario a desbanear')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('mute')
    .setDescription('Silencia (timeout) a un usuario.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuario a mutear')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('tiempo')
        .setDescription('Duración del mute (ej: 30m, 1h, 1d)')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('razon')
        .setDescription('Motivo del mute')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('unmute')
    .setDescription('Quita el silencio a un usuario.')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuario a desmutear')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('say')
    .setDescription('Hace que el bot diga un mensaje.')
    .addStringOption(option =>
      option
        .setName('mensaje')
        .setDescription('El mensaje que quieres que escriba el bot')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('banip')
    .setDescription('Simula un baneo por IP (bloqueo total de usuario y aviso en logs).')
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('El usuario que deseas banear por IP')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('razon')
        .setDescription('Razón del baneo por IP')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('ip')
    .setDescription('Muestra la información de conexión y tienda del servidor.'),

  new SlashCommandBuilder()
    .setName('boost')
    .setDescription('Envía el mensaje de recompensas por boost.'),

  new SlashCommandBuilder()
    .setName('canal-privado')
    .setDescription('Oculta un canal a @everyone y permite verlo al rol verificado.')
    .addChannelOption(option =>
      option
        .setName('canal')
        .setDescription('El canal que quieres hacer privado')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('serverinfo')
    .setDescription('Muestra información básica del servidor, miembros, boosts y más.'),

  new SlashCommandBuilder()
    .setName('ticket_priority')
    .setDescription('Marca la prioridad del ticket actual.')
    .addStringOption(option =>
      option
        .setName('nivel')
        .setDescription('Nivel de prioridad del ticket')
        .setRequired(true)
        .addChoices(
          { name: '🟢 Baja', value: 'baja' },
          { name: '🟡 Media', value: 'media' },
          { name: '🟠 Alta', value: 'alta' },
          { name: '🔴 Urgente', value: 'urgente' }
        )
    ),

  new SlashCommandBuilder()
    .setName('lock')
    .setDescription('Bloquea el canal actual para que @everyone no pueda escribir.')
    .addStringOption(option =>
      option
        .setName('razon')
        .setDescription('Motivo del bloqueo (opcional)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('Desbloquea el canal actual para que @everyone pueda volver a escribir.'),

  new SlashCommandBuilder()
    .setName('afk')
    .setDescription('Te marca como AFK y avisa si alguien te menciona.')
    .addStringOption(option =>
      option
        .setName('razon')
        .setDescription('Motivo de tu ausencia (opcional)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('estado')
    .setDescription('Consulta el estado en tiempo real del servidor de Minecraft TheronMC.'),

  new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('Configura el modo lento (slowmode) del canal actual.')
    .addIntegerOption(option =>
      option
        .setName('segundos')
        .setDescription('Segundos de espera entre mensajes (0 para desactivar, máx 21600)')
        .setMinValue(0)
        .setMaxValue(21600)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('slowmode-remove')
    .setDescription('Quita el modo lento (slowmode) del canal actual.'),

  new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Elimina entre 1 y 100 mensajes recientes del canal actual.')
    .addIntegerOption(option =>
      option
        .setName('cantidad')
        .setDescription('Número de mensajes a borrar (1-100)')
        .setMinValue(1)
        .setMaxValue(100)
        .setRequired(true)
    )
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Filtrar por mensajes de un usuario específico (opcional)')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('ticket_transcript')
    .setDescription('Genera y envía la transcripción del ticket actual sin cerrarlo.'),

  new SlashCommandBuilder()
    .setName('ss-info')
    .setDescription('Envía un embed con las reglas y requisitos rápidos de ScreenShare.'),

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Muestra la lista actualizada de todos los comandos disponibles del bot.')
].map(command => command.toJSON());

client.once('clientReady', async () => {
  console.log(`🤖 Bot iniciado con éxito como ${client.user.tag}`);

  // Cachear invitaciones de todos los servidores
  for (const guild of client.guilds.cache.values()) {
    await cacheGuildInvites(guild);
  }

  await updateTicketsPresence();
  setInterval(() => {
    updateTicketsPresence();
  }, PRESENCE_ROTATE_MS);

  // Restaurar sorteos guardados en disco
  const savedGiveaways = loadGiveawaysFromDisk();
  for (const g of savedGiveaways) {
    giveawaysMap.set(g.messageId, {
      ...g,
      participants: Array.isArray(g.participants) ? g.participants : [],
      winners: Array.isArray(g.winners) ? g.winners : [],
      timeoutId: null
    });
    if (!g.ended) {
      if (Date.now() >= g.endsAt) {
        await finishGiveaway(g.messageId);
      } else {
        scheduleGiveawayTimer(giveawaysMap.get(g.messageId));
      }
    }
  }

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    await rest.put(
      Routes.applicationCommands(client.user.id),
      { body: commands }
    );
    console.log('✅ Comandos Slash registrados correctamente.');
  } catch (error) {
    console.error('❌ Error al registrar comandos:', error);
  }
});

client.on('inviteCreate', async invite => {
  if (!invite.guild) return;
  const map = guildInvitesCache.get(invite.guild.id) || new Map();
  map.set(invite.code, {
    uses: invite.uses || 0,
    inviterId: invite.inviter?.id || null
  });
  guildInvitesCache.set(invite.guild.id, map);
});

client.on('inviteDelete', async invite => {
  if (!invite.guild) return;
  const map = guildInvitesCache.get(invite.guild.id);
  if (map) map.delete(invite.code);
});

// --- SISTEMA DE MODERACIÓN AUTOMÁTICA + POSTULACIONES PASO A PASO ---
client.on('messageCreate', async message => {
  if (message.author.bot || !message.guild) return;

  // Sistema AFK: quitar estado si el usuario escribe y avisar si mencionan a alguien AFK
  if (afkUsers.has(message.author.id)) {
    afkUsers.delete(message.author.id);
    const backMsg = await message.reply('👋 ¡Bienvenido de vuelta! Se te ha quitado el estado **AFK**.').catch(() => null);
    if (backMsg) setTimeout(() => backMsg.delete().catch(() => {}), 5000);
  }

  if (message.mentions.users.size > 0) {
    const afkMentions = [];
    for (const [uid, u] of message.mentions.users) {
      if (uid === message.author.id) continue;
      if (afkUsers.has(uid)) {
        const info = afkUsers.get(uid);
        const sinceUnix = Math.floor(info.since / 1000);
        afkMentions.push(`💤 **${u.username}** está AFK (<t:${sinceUnix}:R>) — **Motivo:** ${info.reason}`);
      }
    }
    if (afkMentions.length > 0) {
      const afkNotice = await message.reply(afkMentions.join('\n')).catch(() => null);
      if (afkNotice) setTimeout(() => afkNotice.delete().catch(() => {}), 8000);
    }
  }

  // Reiniciar temporizador de inactividad de 5h si escribe el creador del ticket
  const inactivityEntry = ticketInactivityTimers.get(message.channel.id);
  if (inactivityEntry && message.author.id === inactivityEntry.ownerId) {
    startOrResetTicketInactivity(message.guild.id, message.channel.id, inactivityEntry.ownerId);
  }

  const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);

  // Baneo automático al escribir en el canal 1573628071418925077
  if (message.channel.id === AUTO_BAN_CHANNEL_ID) {
    const isStaffMember = member?.roles.cache.has(STAFF_ROLE_ID)
      || member?.roles.cache.has(REQUIRED_ROLE_ID)
      || member?.roles.cache.has(SSTEAM_LEAD_ROLE_ID)
      || member?.permissions.has(PermissionFlagsBits.Administrator);

    if (isStaffMember) return;

    const rawReason = message.content.trim();
    const banReason = rawReason.length > 0
      ? rawReason.slice(0, 450)
      : `Escribió en el canal antibots <#${AUTO_BAN_CHANNEL_ID}>`;

    banAppealRecords.set(message.author.id, {
      guildId: message.guild.id,
      guildName: message.guild.name,
      reason: banReason,
      bannedAt: Date.now()
    });

    const appealButton = new ButtonBuilder()
      .setCustomId(`open_ban_appeal:${message.author.id}`)
      .setLabel('Apelar')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('⚖️');

    const appealRow = new ActionRowBuilder().addComponents(appealButton);

    const dmEmbed = new EmbedBuilder()
      .setTitle(`🔨 Has sido baneado de ${message.guild.name}`)
      .setDescription(
        `Has sido baneado por escribir en <#${AUTO_BAN_CHANNEL_ID}>.\n\n` +
        `**Motivo del baneo:**\n> ${banReason}\n\n` +
        `Si deseas apelar este baneo, pulsa el botón **Apelar** de abajo.`
      )
      .setColor(0xED4245)
      .setTimestamp();

    await safeSendDM(message.author, { embeds: [dmEmbed], components: [appealRow] }, message.guild);
    await message.delete().catch(() => {});

    try {
      await message.guild.members.ban(message.author.id, {
        reason: `[ANTIBOTS ${AUTO_BAN_CHANNEL_ID}] ${banReason}`
      });

      const logsChannel = message.guild.channels.cache.get(LOGS_CHANNEL_ID);
      if (logsChannel) {
        const logEmbed = new EmbedBuilder()
          .setTitle('🔨 Baneo Automático (Antibots)')
          .setColor(0x990000)
          .addFields(
            { name: '👤 Usuario', value: `${message.author} (\`${message.author.tag}\` / \`${message.author.id}\`)`, inline: true },
            { name: '📍 Canal', value: `<#${AUTO_BAN_CHANNEL_ID}>`, inline: true },
            { name: '📄 Razón', value: banReason, inline: false }
          )
          .setTimestamp();
        await logsChannel.send({ embeds: [logEmbed] }).catch(() => {});
      }
    } catch (error) {
      console.error('Error al banear usuario en el canal antibots:', error);
    }
    return;
  }

  // Flujo paso a paso de postulaciones (Staff y SS Team) en el canal aparte del postulante
  const appSession = activeApplications.get(message.author.id);
  if (appSession && message.channel.id === appSession.channelId && message.guild.id === appSession.guildId) {
    const rawContent = message.content.trim();
    const cfg = getApplicationTypeConfig(appSession.appType || 'staff');

    if (rawContent.toLowerCase() === 'cancelar') {
      activeApplications.delete(message.author.id);
      channelApplicationData.delete(message.channel.id);
      await message.channel.send('❌ Has cancelado tu postulación.');
      setTimeout(() => {
        message.channel.delete().catch(() => {});
      }, 3000);
      return;
    }

    const attachmentUrls = message.attachments.size > 0
      ? Array.from(message.attachments.values()).map(a => a.url).join(' ')
      : '';
    const fullAnswer = [rawContent, attachmentUrls].filter(Boolean).join(' ').trim();

    if (fullAnswer.length === 0) {
      await message.channel.send('⚠️ Escribe una respuesta para continuar (o `cancelar` para salir).');
      return;
    }

    appSession.answers.push(fullAnswer);
    channelApplicationData.set(message.channel.id, {
      userId: message.author.id,
      appType: cfg.type,
      answers: [...appSession.answers]
    });
    appSession.step += 1;

    if (appSession.step < cfg.questions.length) {
      const nextQuestion = cfg.questions[appSession.step];
      await message.channel.send(`**Pregunta ${appSession.step + 1}/${cfg.questions.length}:**\n${nextQuestion}`);
    } else {
      activeApplications.delete(message.author.id);

      const appId = `${message.author.id}_${Date.now()}`;
      completedApplications.set(appId, {
        userId: message.author.id,
        guildId: message.guild.id,
        channelId: message.channel.id,
        appType: cfg.type,
        answers: appSession.answers
      });

      channelApplicationData.set(message.channel.id, {
        userId: message.author.id,
        appType: cfg.type,
        answers: [...appSession.answers]
      });

      const summaryEmbed = buildApplicationSummaryEmbed(message.author, appSession.answers, cfg.type);
      const acceptButton = new ButtonBuilder()
        .setCustomId(`app_accept:${appId}`)
        .setLabel('Aceptar postulación')
        .setStyle(ButtonStyle.Success)
        .setEmoji('✅');

      const rejectButton = new ButtonBuilder()
        .setCustomId(`app_reject:${appId}`)
        .setLabel('Rechazar postulación')
        .setStyle(ButtonStyle.Danger)
        .setEmoji('❌');

      const actionRow = new ActionRowBuilder().addComponents(acceptButton, rejectButton);

      await message.channel.send({
        content: `🎉 ¡Gracias por completar tu postulación de **${cfg.label}**, ${message.author}! <@&${cfg.reviewerRoleId}>`,
        embeds: [summaryEmbed],
        components: [actionRow]
      });
    }
    return;
  }

  if (!member) return;

  const isStaff = member.roles.cache.has(STAFF_ROLE_ID) || member.permissions.has(PermissionFlagsBits.Administrator);
  if (isStaff) return;

  const isInTicket = message.channel.name && message.channel.name.includes('ticket');

  // Spam de menciones a usuarios (@user) -> 10 minutos de aislamiento (incluye tickets) y luego borra el mensaje
  if (message.mentions.users.size > 0) {
    const now = Date.now();
    const key = `${message.guild.id}-${message.author.id}`;
    const history = (userMentionSpam.get(key) || []).filter(ts => now - ts < MENTION_SPAM_WINDOW_MS);
    history.push(now);
    userMentionSpam.set(key, history);

    if (history.length >= MENTION_SPAM_LIMIT) {
      userMentionSpam.delete(key);
      try {
        const diezMinMs = 10 * 60 * 1000;
        await member.timeout(diezMinMs, 'Spam de menciones a usuarios (@user)');

        await safeSendDM(message.author, {
          content: `⚠️ Has sido aislado en **${message.guild.name}** durante **10 minutos**.\n- **Motivo:** Spam de menciones a usuarios (\`@user\`)`
        }, message.guild);

        await message.delete().catch(() => {});

        const aviso = await message.channel.send(`⚠️ ${message.author}, está prohibido hacer spam de menciones a usuarios. Has sido aislado durante **10 minutos**.`);
        setTimeout(() => aviso.delete().catch(() => {}), 5000);
      } catch (error) {
        console.error('Error al aislar por spam de tags:', error);
      }
      return;
    }
  }

  const contentLower = message.content.toLowerCase();

  if (contentLower.includes('https://discord.gg/') && !isInTicket) {
    try {
      const unDiaMs = 24 * 60 * 60 * 1000;
      await member.timeout(unDiaMs, 'Envío de enlaces de invitación no permitidos (https://discord.gg/)');

      await safeSendDM(message.author, {
        content: `⚠️ Has sido aislado en **${message.guild.name}** durante **1 día**.\n- **Motivo:** Envío de enlaces de invitación no permitidos (\`https://discord.gg/\`)`
      }, message.guild);

      await message.delete().catch(() => {});

      const aviso = await message.channel.send(`⚠️ ${message.author}, está prohibido enviar enlaces que empiecen por \`https://discord.gg/\`. Has sido aislado durante **1 día**.`);
      setTimeout(() => aviso.delete().catch(() => {}), 5000);
    } catch (error) {
      console.error('Error al aislar por enlace de invitación:', error);
    }
    return;
  }

  const contieneInsulto = INSULTOS.some(insulto => contentLower.includes(insulto));
  if (contieneInsulto) {
    try {
      const unaHoraMs = 60 * 60 * 1000;
      await member.timeout(unaHoraMs, 'Uso de lenguaje inapropiado / insultos');

      await safeSendDM(message.author, {
        content: `⚠️ Has sido aislado en **${message.guild.name}** durante **1 hora**.\n- **Motivo:** Uso de lenguaje inapropiado / insultos`
      }, message.guild);

      await message.delete().catch(() => {});

      const aviso = await message.channel.send(`⚠️ ${message.author}, el uso de insultos no está permitido en este servidor. Has sido aislado durante **1 hora**.`);
      setTimeout(() => aviso.delete().catch(() => {}), 5000);
    } catch (error) {
      console.error('Error al aislar por insulto:', error);
    }
  }
});

// ==========================================
// --- SUPER SISTEMA DE LOGS AVANZADOS ---
// ==========================================

client.on('messageDelete', async message => {
  if (!message.guild || message.author?.bot) return;

  const isInTicket = message.channel?.name && message.channel.name.includes('ticket');
  const mentionedUsers = message.mentions?.users ? Array.from(message.mentions.users.values()).filter(u => !u.bot) : [];

  if (!isInTicket && mentionedUsers.length > 0) {
    const mentionedLabels = mentionedUsers.map(u => {
      const m = message.guild.members.cache.get(u.id);
      return m ? `@${m.displayName}` : `@${u.username}`;
    }).join(', ');

    const authorMember = message.guild.members.cache.get(message.author.id);
    const authorLabel = authorMember ? `@${authorMember.displayName}` : `@${message.author.username}`;

    const ghostPingEmbed = new EmbedBuilder()
      .setTitle('👻 Se ha detectado un ping fantasma')
      .setColor(0xFF0000)
      .addFields(
        { name: 'Autor', value: `\`${authorLabel}\``, inline: true },
        { name: 'Mencionado', value: `\`${mentionedLabels}\``, inline: true },
        {
          name: 'Contenido',
          value: message.content
            ? (message.content.length > 1024 ? message.content.slice(0, 1021) + '...' : message.content)
            : '*[Sin contenido]*',
          inline: false
        }
      )
      .setFooter({ text: 'TheronMc Network' })
      .setTimestamp();

    await message.channel.send({ embeds: [ghostPingEmbed] }).catch(() => {});
  }

  const logsChannel = message.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('🗑️ Mensaje Borrado')
    .setColor(0xFF0000)
    .addFields(
      { name: '👤 Autor', value: `${message.author} (\`${message.author.tag}\`)`, inline: true },
      { name: '📍 Canal', value: `${message.channel}`, inline: true },
      { name: '💬 Contenido', value: message.content ? (message.content.length > 1024 ? message.content.slice(0, 1021) + '...' : message.content) : '*[Sin contenido o multimedia]*' }
    )
    .setTimestamp();

  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('messageUpdate', async (oldMessage, newMessage) => {
  if (!newMessage.guild || newMessage.author?.bot) return;
  if (oldMessage.content === newMessage.content) return;
  const logsChannel = newMessage.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('✏️ Mensaje Editado')
    .setColor(0xFEE75C)
    .addFields(
      { name: '👤 Autor', value: `${newMessage.author} (\`${newMessage.author.tag}\`)`, inline: true },
      { name: '📍 Canal', value: `${newMessage.channel}`, inline: true },
      { name: '❌ Antes', value: oldMessage.content ? (oldMessage.content.length > 1024 ? oldMessage.content.slice(0, 1021) + '...' : oldMessage.content) : '*[Sin contenido]*' },
      { name: '✨ Después', value: newMessage.content ? (newMessage.content.length > 1024 ? newMessage.content.slice(0, 1021) + '...' : newMessage.content) : '*[Sin contenido]*' }
    )
    .setTimestamp();

  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  const logsChannel = newMember.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const addedRoles = newMember.roles.cache.filter(role => !oldMember.roles.cache.has(role.id));
  if (addedRoles.size > 0) {
    const embed = new EmbedBuilder()
      .setTitle('➕ Rol Asignado a Usuario')
      .setColor(0x57F287)
      .addFields(
        { name: '👤 Usuario', value: `${newMember} (\`${newMember.user.tag}\`)`, inline: false },
        { name: '🏷️ Roles Añadidos', value: addedRoles.map(r => `${r}`).join(', '), inline: false }
      )
      .setTimestamp();
    await logsChannel.send({ embeds: [embed] }).catch(() => {});
  }

  const removedRoles = oldMember.roles.cache.filter(role => !newMember.roles.cache.has(role.id));
  if (removedRoles.size > 0) {
    const embed = new EmbedBuilder()
      .setTitle('➖ Rol Retirado a Usuario')
      .setColor(0xED4245)
      .addFields(
        { name: '👤 Usuario', value: `${newMember} (\`${newMember.user.tag}\`)`, inline: false },
        { name: '🏷️ Roles Quitados', value: removedRoles.map(r => `${r}`).join(', '), inline: false }
      )
      .setTimestamp();
    await logsChannel.send({ embeds: [embed] }).catch(() => {});
  }

  if (oldMember.nickname !== newMember.nickname) {
    const embed = new EmbedBuilder()
      .setTitle('📝 Cambio de Apodo')
      .setColor(0x3498DB)
      .addFields(
        { name: '👤 Usuario', value: `${newMember} (\`${newMember.user.tag}\`)`, inline: false },
        { name: '❌ Apodo Anterior', value: oldMember.nickname || '*Ninguno*', inline: true },
        { name: '✨ Apodo Nuevo', value: newMember.nickname || '*Ninguno*', inline: true }
      )
      .setTimestamp();
    await logsChannel.send({ embeds: [embed] }).catch(() => {});
  }
});

client.on('guildMemberAdd', async member => {
  const guild = member.guild;
  const logsChannel = guild.channels.cache.get(LOGS_CHANNEL_ID);

  // --- DETECCIÓN ANTIRAID ---
  const now = Date.now();
  const joinTimestamps = (recentJoinsByGuild.get(guild.id) || []).filter(ts => now - ts <= ANTIRAID_WINDOW_MS);
  joinTimestamps.push(now);
  recentJoinsByGuild.set(guild.id, joinTimestamps);

  const isExemptFromAntiraid = member.user.bot
    || member.permissions.has(PermissionFlagsBits.Administrator)
    || member.roles.cache.has(STAFF_ROLE_ID)
    || member.roles.cache.has(REQUIRED_ROLE_ID);

  if (joinTimestamps.length >= ANTIRAID_JOIN_LIMIT && !isAntiraidActive(guild.id)) {
    antiraidActiveUntil.set(guild.id, now + ANTIRAID_ALERT_DURATION_MS);
    recentJoinsByGuild.set(guild.id, []);

    if (logsChannel) {
      const raidAlertEmbed = new EmbedBuilder()
        .setTitle('🚨 ALERTA ANTIRAID ACTIVADA')
        .setDescription(
          `Se han detectado **${joinTimestamps.length}** ingresos en menos de **${Math.round(ANTIRAID_WINDOW_MS / 1000)} segundos**.\n\n` +
          `El modo **AntiRaid** queda activo durante **2 minutos** y expulsará automáticamente a nuevos ingresos sospechosos.`
        )
        .setColor(0xFF0000)
        .setTimestamp();
      await logsChannel.send({ embeds: [raidAlertEmbed] }).catch(() => {});
    }
  }

  if (isAntiraidActive(guild.id) && !isExemptFromAntiraid) {
    try {
      await member.kick('Sistema AntiRaid activado por entradas masivas');
      if (logsChannel) {
        const kickRaidEmbed = new EmbedBuilder()
          .setTitle('🛡️ Usuario Expulsado por AntiRaid')
          .setColor(0xED4245)
          .addFields(
            { name: '👤 Usuario', value: `${member.user.tag} (\`${member.id}\`)`, inline: true },
            { name: '📅 Cuenta creada', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true }
          )
          .setTimestamp();
        await logsChannel.send({ embeds: [kickRaidEmbed] }).catch(() => {});
      }
      return;
    } catch (err) {
      console.error('Error expulsando usuario en AntiRaid:', err);
    }
  }

  // --- DETECCIÓN DE INVITACIÓN ---
  try {
    const newInvites = await guild.invites.fetch().catch(() => null);
    const oldInvites = guildInvitesCache.get(guild.id);
    if (newInvites && oldInvites) {
      let usedInviterId = null;
      for (const [code, inv] of newInvites) {
        const prev = oldInvites.get(code);
        const prevUses = prev ? prev.uses : 0;
        if ((inv.uses || 0) > prevUses) {
          usedInviterId = inv.inviter?.id || prev?.inviterId || null;
          break;
        }
      }
      if (usedInviterId) {
        recordInviteUsage(guild.id, usedInviterId, member.id);
      }
      await cacheGuildInvites(guild);
    }
  } catch (err) {
    console.error('Error comprobando invitación en guildMemberAdd:', err);
  }

  await updateServerCounters(guild);

  if (guild.id === '1261717989279928350') {
    const welcomeChannel = guild.channels.cache.get(WELCOME_CHANNEL_ID);
    if (welcomeChannel) {
      const memberCount = guild.memberCount;
      const welcomeEmbed = new EmbedBuilder()
        .setTitle('¡BIENVENIDO!')
        .setDescription(
          `**TheronMC Network**\n` +
          `𝐁𝐈𝐄𝐍𝐕𝐄𝐍𝐈𝐃𝐎 𝐀 TheronMC Network ${member} ahora eres el usuario **${memberCount.toLocaleString()}**\n` +
          `𝙴𝚂𝙿𝙴𝚁𝙾 𝚀𝚄𝙴 𝚃𝙴 𝙳𝙸𝚅𝙸𝙴𝚁𝚃𝙰𝚂 𝙴𝙽 𝙴𝚂𝚃𝙴 𝚂𝙴𝚁𝚅𝙸𝙳𝙾𝚁...\n\n` +
          `Aquí encontrarás a muchos usuarios con los cuáles podrás socializar y hacerte su amigo.\n` +
          `🛒📜 Antes de nada... Lee las reglas del servidor para evitar que te sancionen https://discord.com/channels/1261717989279928350/1535048346476089364 y https://discord.com/channels/1261717989279928350/1300663364472803439.\n` +
          `📜 Para chatear y socializar puedes usar https://discord.com/channels/1261717989279928350/1470815692554108929 y para hablar de otros temas puedes usar https://discord.com/channels/1261717989279928350/1452124848892411945.\n` +
          `🔧 Sigue invitando para ser una comunidad mucho más grande!!`
        )
        .setColor(0xFF0000)
        .setImage('https://images-ext-1.discordapp.net/external/VR1fgG2MDph4K7mHsmE6QO62lVcbY8-8VlrNCgXhhsQ/https/cdn.nekotina.com/guilds/1261717989279928350/9a6c9e55-05cd-4851-90b0-d29dc7a1ee42.jpg?format=webp');

      await welcomeChannel.send({ content: `${member}`, embeds: [welcomeEmbed] }).catch(() => {});
    }
  }

  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('📥 Usuario Unido')
    .setColor(0x57F287)
    .addFields(
      { name: '👤 Usuario', value: `${member} (\`${member.user.tag}\`)`, inline: true },
      { name: '🆔 ID', value: `\`${member.id}\``, inline: true },
      { name: '📅 Cuenta creada', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: false }
    )
    .setTimestamp();
  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('guildMemberRemove', async member => {
  await updateServerCounters(member.guild);
  await cacheGuildInvites(member.guild);

  const logsChannel = member.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('📤 Usuario Salió')
    .setColor(0xED4245)
    .addFields(
      { name: '👤 Usuario', value: `${member.user.tag} (\`${member.id}\`)`, inline: true }
    )
    .setTimestamp();
  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('channelCreate', async channel => {
  clearTicketInactivityTimers(channel.id);
  if (!channel.guild) return;
  const logsChannel = channel.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('📁 Canal Creado')
    .setColor(0x2ECC71)
    .addFields(
      { name: '📌 Nombre', value: `${channel.name}`, inline: true },
      { name: '📋 Tipo', value: `${ChannelType[channel.type] || 'Desconocido'}`, inline: true }
    )
    .setTimestamp();
  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('channelDelete', async channel => {
  clearTicketInactivityTimers(channel.id);
  if (!channel.guild) return;
  const logsChannel = channel.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('🗑️ Canal Eliminado')
    .setColor(0xE74C3C)
    .addFields(
      { name: '📌 Nombre', value: `${channel.name}`, inline: true },
      { name: '📋 Tipo', value: `${ChannelType[channel.type] || 'Desconocido'}`, inline: true }
    )
    .setTimestamp();
  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('roleCreate', async role => {
  const logsChannel = role.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('🏷️ Rol Creado')
    .setColor(0x2ECC71)
    .addFields(
      { name: '📌 Nombre', value: `${role.name}`, inline: true },
      { name: '🆔 ID', value: `\`${role.id}\``, inline: true }
    )
    .setTimestamp();
  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('roleDelete', async role => {
  const logsChannel = role.guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const embed = new EmbedBuilder()
    .setTitle('🏷️ Rol Eliminado')
    .setColor(0xE74C3C)
    .addFields(
      { name: '📌 Nombre', value: `${role.name}`, inline: true },
      { name: '🆔 ID', value: `\`${role.id}\``, inline: true }
    )
    .setTimestamp();
  await logsChannel.send({ embeds: [embed] }).catch(() => {});
});

client.on('guildAuditLogEntryCreate', async (auditLogEntry, guild) => {
  const logsChannel = guild.channels.cache.get(LOGS_CHANNEL_ID);
  if (!logsChannel) return;

  const { action, executor, target, reason } = auditLogEntry;

  if (action === AuditLogEvent.MemberBanAdd) {
    const embed = new EmbedBuilder()
      .setTitle('🔨 Usuario Baneado')
      .setColor(0x990000)
      .addFields(
        { name: '👤 Usuario', value: `${target ? `${target.tag || target} (\`${target.id}\`)` : 'Desconocido'}`, inline: true },
        { name: '🛡️ Moderador', value: `${executor ? `${executor} (\`${executor.tag}\`)` : 'Desconocido'}`, inline: true },
        { name: '📄 Razón', value: reason || 'Sin razón especificada' }
      )
      .setTimestamp();
    return logsChannel.send({ embeds: [embed] }).catch(() => {});
  }

  if (action === AuditLogEvent.MemberKick) {
    const embed = new EmbedBuilder()
      .setTitle('👢 Usuario Kickeado (Expulsado)')
      .setColor(0xFFA500)
      .addFields(
        { name: '👤 Usuario', value: `${target ? `${target.tag || target} (\`${target.id}\`)` : 'Desconocido'}`, inline: true },
        { name: '🛡️ Moderador', value: `${executor ? `${executor} (\`${executor.tag}\`)` : 'Desconocido'}`, inline: true },
        { name: '📄 Razón', value: reason || 'Sin razón especificada' }
      )
      .setTimestamp();
    return logsChannel.send({ embeds: [embed] }).catch(() => {});
  }

  if (action === AuditLogEvent.MemberUpdate) {
    const changes = auditLogEntry.changes;
    const timeoutChange = changes.find(c => c.key === 'communication_disabled_until');

    if (timeoutChange) {
      const isTimeoutAdded = timeoutChange.new !== null;
      if (!isTimeoutAdded) return;

      const embed = new EmbedBuilder()
        .setTitle('🔇 Usuario Silenciado (Timeout)')
        .setColor(0xED4245)
        .addFields(
          { name: '👤 Usuario', value: `${target ? `${target} (\`${target.tag}\`)` : 'Desconocido'}`, inline: true },
          { name: '🛡️ Moderador', value: `${executor ? `${executor} (\`${executor.tag}\`)` : 'Desconocido'}`, inline: true },
          { name: '⏰ Expira', value: `<t:${Math.floor(new Date(timeoutChange.new).getTime() / 1000)}:R>`, inline: true },
          { name: '📄 Razón', value: reason || 'Sin razón especificada' }
        )
        .setTimestamp();
      return logsChannel.send({ embeds: [embed] }).catch(() => {});
    }
  }
});

async function safeInteractionReply(interaction, payload) {
  try {
    if (interaction.deferred || interaction.replied) {
      return await interaction.editReply(payload);
    }
    return await interaction.reply(payload);
  } catch (err) {
    if (err?.code === 10062) {
      console.warn('[WARN] Interacción expirada (10062), no se pudo enviar respuesta a Discord.');
      return null;
    }
    throw err;
  }
}

// ==========================================
// --- MANEJO DE INTERACCIONES Y COMANDOS ---
// ==========================================

client.on('interactionCreate', async interaction => {

  if (interaction.isChatInputCommand()) {
    await logCommandUsage(interaction);

        // Comando /warn
    if (interaction.commandName === 'warn') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        return safeInteractionReply(interaction, {
          content: '❌ No tienes permisos para advertir usuarios.',
          ephemeral: true
        });
      }

      // Responde/aplaza de inmediato para que no caduque en 3s
      await interaction.deferReply({ ephemeral: true }).catch(() => null);

      const targetUser = interaction.options.getUser('usuario');
      const reason = interaction.options.getString('razon')?.trim() || 'Sin razón especificada';

      const warnsData = loadWarnsData();
      if (!warnsData[interaction.guild.id]) warnsData[interaction.guild.id] = {};
      if (!warnsData[interaction.guild.id][targetUser.id]) warnsData[interaction.guild.id][targetUser.id] = [];

      const warnEntry = {
        id: `W-${Date.now().toString(36).toUpperCase().slice(-5)}`,
        reason,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        createdAt: Date.now()
      };

      warnsData[interaction.guild.id][targetUser.id].push(warnEntry);
      saveWarnsData(warnsData);

      const totalWarns = warnsData[interaction.guild.id][targetUser.id].length;

      await safeSendDM(targetUser, {
        content: `⚠️ Has recibido una advertencia (**${warnEntry.id}**) en **${interaction.guild.name}**.\n- **Motivo:** ${reason}\n- **Total de warns:** ${totalWarns}`
      }, interaction.guild);

      const logsChannel = interaction.guild.channels.cache.get(LOGS_CHANNEL_ID);
      if (logsChannel) {
        const logEmbed = new EmbedBuilder()
          .setTitle('⚠️ Usuario Advertido (Warn)')
          .setColor(0xFEE75C)
          .addFields(
            { name: '👤 Usuario', value: `${targetUser} (\`${targetUser.tag}\`)`, inline: true },
            { name: '🛡️ Moderador', value: `${interaction.user} (\`${interaction.user.tag}\`)`, inline: true },
            { name: '🆔 ID Warn', value: `\`${warnEntry.id}\``, inline: true },
            { name: '📊 Total Warns', value: `**${totalWarns}**`, inline: true },
            { name: '📄 Motivo', value: reason, inline: false }
          )
          .setTimestamp();
        await logsChannel.send({ embeds: [logEmbed] }).catch(() => {});
      }

      return safeInteractionReply(interaction, {
        content: `✅ Se ha añadido la warn \`${warnEntry.id}\` a **${targetUser.tag}** (Total: **${totalWarns}**).`,
        ephemeral: true
      });
    }


    // Comando /unwarn
    if (interaction.commandName === 'unwarn') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        return interaction.reply({ content: '❌ No tienes permisos para quitar advertencias.', ephemeral: true });
      }

      const targetUser = interaction.options.getUser('usuario');
      const warnIdInput = interaction.options.getString('id')?.trim().toUpperCase();

      const warnsData = loadWarnsData();
      const userWarns = warnsData[interaction.guild.id]?.[targetUser.id] || [];

      if (userWarns.length === 0) {
        return interaction.reply({
          content: `ℹ️ **${targetUser.tag}** no tiene ninguna warn registrada.`,
          ephemeral: true
        });
      }

      let removedWarn = null;
      if (warnIdInput) {
        const idx = userWarns.findIndex(w => w.id.toUpperCase() === warnIdInput);
        if (idx === -1) {
          return interaction.reply({
            content: `❌ No se encontró ninguna warn con ID \`${warnIdInput}\` para **${targetUser.tag}**.`,
            ephemeral: true
          });
        }
        [removedWarn] = userWarns.splice(idx, 1);
      } else {
        removedWarn = userWarns.pop();
      }

      warnsData[interaction.guild.id][targetUser.id] = userWarns;
      saveWarnsData(warnsData);

      return interaction.reply({
        content: `✅ Se ha eliminado la warn \`${removedWarn.id}\` de **${targetUser.tag}** (Restantes: **${userWarns.length}**).`,
        ephemeral: true
      });
    }

    // Comando /warns
    if (interaction.commandName === 'warns') {
      const isStaff = interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({
          content: '❌ Solo el staff puede usar el comando `/warns`.',
          ephemeral: true
        });
      }
      const targetUser = interaction.options.getUser('usuario') || interaction.user;
      const warnsData = loadWarnsData();
      const userWarns = warnsData[interaction.guild.id]?.[targetUser.id] || [];

      if (userWarns.length === 0) {
        return interaction.reply({
          content: `✅ **${targetUser.tag}** no tiene advertencias (0 warns).`,
          ephemeral: true
        });
      }

      const listText = userWarns.slice(-10).map((w, i) => {
        const ts = Math.floor(w.createdAt / 1000);
        return `**${i + 1}. \`${w.id}\`** — ${w.reason}\n> Por <@${w.moderatorId}> • <t:${ts}:R>`;
      }).join('\n\n');

      const warnsEmbed = new EmbedBuilder()
        .setTitle(`⚠️ Advertencias de ${targetUser.tag}`)
        .setDescription(listText)
        .setColor(0xFEE75C)
        .setFooter({ text: `Total de warns: ${userWarns.length}` })
        .setTimestamp();

      return interaction.reply({ embeds: [warnsEmbed], ephemeral: true });
    }

    // Comando /invites
    if (interaction.commandName === 'invites') {
      const targetUser = interaction.options.getUser('usuario') || interaction.user;
      const invitesData = loadInvitesData();
      const record = invitesData[interaction.guild.id]?.[targetUser.id] || { total: 0, invitedUsers: [] };

      const recentLines = (record.invitedUsers || []).slice(-5).reverse().map(entry => {
        const ts = Math.floor(entry.joinedAt / 1000);
        return `• <@${entry.userId}> — <t:${ts}:R>`;
      });

      const invitesEmbed = new EmbedBuilder()
        .setTitle(`📨 Invitaciones de ${targetUser.tag}`)
        .setColor(0x5865F2)
        .addFields(
          { name: '👥 Total de personas invitadas', value: `**${record.total}**`, inline: false },
          {
            name: '🕒 Últimos invitados',
            value: recentLines.length > 0 ? recentLines.join('\n') : '*Sin registros recientes*',
            inline: false
          }
        )
        .setTimestamp();

      return interaction.reply({ embeds: [invitesEmbed], ephemeral: true });
    }

    if (['postulaciones_ssteam-abrir', 'postulaciones_ssteam-cerrar'].includes(interaction.commandName)) {
      const hasSsLeadRole = interaction.member?.roles?.cache?.has(SSTEAM_LEAD_ROLE_ID)
        || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
      if (!hasSsLeadRole) {
        return interaction.reply({
          content: `❌ Solo los usuarios con el rol <@&${SSTEAM_LEAD_ROLE_ID}> pueden usar este comando.`,
          ephemeral: true
        });
      }
    }

    if ([
      'video',
      'directo',
      'panel-verificacion',
      'panel',
      'postulaciones_staff-abrir',
      'postulacoones-abrir',
      'postulaciones_staff-cerrar',
      'postulacion-eliminar',
      'encuesta-cerrar',
      'say',
      'boost'
    ].includes(interaction.commandName)) {
      const hasRequiredRole = interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasRequiredRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para usar este comando. Se requiere el rol correspondiente.',
          ephemeral: true
        });
      }
    }

    if (['sorteo-crear', 'sorteo-terminar', 'sorteo-reroll', 'sorteo-listar'].includes(interaction.commandName)) {
      if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({
          content: '❌ Solo los administradores pueden usar los comandos de sorteos.',
          ephemeral: true
        });
      }
    }

    // Comando /sorteo-crear
    if (interaction.commandName === 'sorteo-crear') {
      const prize = interaction.options.getString('premio').trim();
      const timeStr = interaction.options.getString('tiempo').trim();
      const winnersCount = interaction.options.getInteger('ganadores') || 1;
      const targetChannel = interaction.options.getChannel('canal') || interaction.channel;

      const durationMs = parseDuration(timeStr);
      if (!durationMs) {
        return interaction.reply({
          content: '❌ Tiempo inválido. Usa formatos como `30s`, `15m`, `2h` o `1d`.',
          ephemeral: true
        });
      }

      if (!targetChannel || !targetChannel.isTextBased()) {
        return interaction.reply({
          content: '❌ Selecciona un canal de texto válido.',
          ephemeral: true
        });
      }

      const endsAt = Date.now() + durationMs;
      const draftGiveaway = {
        messageId: 'pending',
        channelId: targetChannel.id,
        guildId: interaction.guild.id,
        hostId: interaction.user.id,
        prize: prize.slice(0, 200),
        winnersCount,
        endsAt,
        ended: false,
        participants: [],
        winners: [],
        timeoutId: null
      };

      await interaction.reply({
        content: `✅ Sorteo de **${draftGiveaway.prize}** creado en ${targetChannel}.`,
        ephemeral: true
      });

      const sentMsg = await targetChannel.send({
        embeds: [buildGiveawayEmbed(draftGiveaway)],
        components: [buildGiveawayButtons(draftGiveaway)]
      }).catch(() => null);

      if (!sentMsg) {
        return interaction.followUp({
          content: '❌ No pude enviar el mensaje del sorteo en el canal seleccionado.',
          ephemeral: true
        });
      }

      draftGiveaway.messageId = sentMsg.id;
      giveawaysMap.set(sentMsg.id, draftGiveaway);
      saveGiveawaysToDisk();
      scheduleGiveawayTimer(draftGiveaway);

      await sentMsg.edit({
        embeds: [buildGiveawayEmbed(draftGiveaway)],
        components: [buildGiveawayButtons(draftGiveaway)]
      }).catch(() => {});
      return;
    }

    // Comando /sorteo-terminar
    if (interaction.commandName === 'sorteo-terminar') {
      const providedId = interaction.options.getString('mensaje_id')?.trim();
      let targetGiveaway = null;

      if (providedId) {
        const g = giveawaysMap.get(providedId);
        if (!g || g.ended) {
          return interaction.reply({
            content: '❌ No se encontró ningún sorteo activo con ese ID de mensaje.',
            ephemeral: true
          });
        }
        targetGiveaway = g;
      } else {
        for (const g of Array.from(giveawaysMap.values()).reverse()) {
          if (!g.ended && g.channelId === interaction.channel.id) {
            targetGiveaway = g;
            break;
          }
        }
        if (!targetGiveaway) {
          for (const g of Array.from(giveawaysMap.values()).reverse()) {
            if (!g.ended && g.guildId === interaction.guild.id) {
              targetGiveaway = g;
              break;
            }
          }
        }
      }

      if (!targetGiveaway) {
        return interaction.reply({
          content: '❌ No hay ningún sorteo activo para terminar.',
          ephemeral: true
        });
      }

      await finishGiveaway(targetGiveaway.messageId);
      return interaction.reply({
        content: `✅ Sorteo de **${targetGiveaway.prize}** finalizado.`,
        ephemeral: true
      });
    }

    // Comando /sorteo-reroll
    if (interaction.commandName === 'sorteo-reroll') {
      const msgId = interaction.options.getString('mensaje_id').trim();
      const giveaway = giveawaysMap.get(msgId);

      if (!giveaway || !giveaway.ended) {
        return interaction.reply({
          content: '❌ No se encontró un sorteo finalizado con ese ID de mensaje.',
          ephemeral: true
        });
      }

      if (!giveaway.participants || giveaway.participants.length === 0) {
        return interaction.reply({
          content: '❌ Este sorteo no tuvo participantes para hacer reroll.',
          ephemeral: true
        });
      }

      const newWinners = pickRandomWinners(giveaway.participants, giveaway.winnersCount);
      giveaway.winners = newWinners;
      saveGiveawaysToDisk();

      const channel = await interaction.guild.channels.fetch(giveaway.channelId).catch(() => null);
      const msg = channel ? await channel.messages.fetch(giveaway.messageId).catch(() => null) : null;
      if (msg) {
        await msg.edit({
          embeds: [buildGiveawayEmbed(giveaway)],
          components: [buildGiveawayButtons(giveaway)]
        }).catch(() => {});
      }

      const mentions = newWinners.map(id => `<@${id}>`).join(', ');
      if (channel && channel.isTextBased()) {
        await channel.send({
          content: `🔄 **Reroll de sorteo (${giveaway.prize}):** Nuevo(s) ganador(es): ${mentions}`
        }).catch(() => {});
      }

      return interaction.reply({
        content: `✅ Reroll realizado: ${mentions}`,
        ephemeral: true
      });
    }

    // Comando /sorteo-listar
    if (interaction.commandName === 'sorteo-listar') {
      const activeList = Array.from(giveawaysMap.values())
        .filter(g => !g.ended && g.guildId === interaction.guild.id);

      if (activeList.length === 0) {
        return interaction.reply({
          content: 'ℹ️ No hay sorteos activos en este servidor en este momento.',
          ephemeral: true
        });
      }

      const lines = activeList.map((g, i) => {
        const endTs = Math.floor(g.endsAt / 1000);
        const count = Array.isArray(g.participants) ? g.participants.length : 0;
        return `**${i + 1}. ${g.prize}** — <#${g.channelId}> • 👥 **${count}** • ⏳ <t:${endTs}:R> • ID: \`${g.messageId}\``;
      });

      const listEmbed = new EmbedBuilder()
        .setTitle('🎉 Sorteos Activos')
        .setDescription(lines.join('\n'))
        .setColor(0xFF73FA)
        .setTimestamp();

      return interaction.reply({ embeds: [listEmbed], ephemeral: true });
    }

    // Comandos /video y /directo
    if (interaction.commandName === 'video' || interaction.commandName === 'directo') {
      const hasPermission = interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(MEDIA_MANAGER_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        return interaction.reply({
          content: '❌ No tienes permisos para publicar anuncios de vídeos o directos.',
          ephemeral: true
        });
      }

      const rawTag = interaction.options.getString('tag').trim();
      const safeTag = rawTag.replace(/@everyone/gi, '').replace(/@here/gi, '').trim();
      const enlace = interaction.options.getString('enlace').trim();
      const titulo = interaction.options.getString('titulo')?.trim();
      const canal = interaction.options.getString('canal')?.trim() || interaction.user.username;

      if (!/^https?:\/\/\S+$/i.test(enlace)) {
        return interaction.reply({
          content: '❌ El enlace debe empezar por `https://` o `http://`.',
          ephemeral: true
        });
      }

      const isStream = interaction.commandName === 'directo';
      const embedTitle = isStream
        ? `🔴 ¡${canal} ESTÁ EN DIRECTO!`
        : `🎬 ¡NUEVO VÍDEO DE ${canal}!`;

      const announceEmbed = new EmbedBuilder()
        .setTitle(embedTitle.slice(0, 256))
        .setDescription(
          (titulo ? `**${titulo}**\n\n` : '') +
          (isStream
            ? `¡${canal} acaba de iniciar directo! Entra a acompañarlo y participa en el chat.\n\n`
            : `¡${canal} ha subido un nuevo vídeo! Entra a verlo y déjale tu apoyo.\n\n`) +
          `━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `📺 **Canal:** \`${canal}\`\n` +
          `👤 **Publicado por:** ${interaction.user}\n` +
          `🔗 **Enlace:** ${enlace}\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━`
        )
        .setColor(isStream ? 0xED4245 : 0x5865F2)
        .setFooter({ text: `Canal: ${canal} • ¡Apoya al creador!` })
        .setTimestamp();

      await interaction.reply({
        content: `✅ Anuncio de **${isStream ? 'directo' : 'vídeo'}** enviado.`,
        ephemeral: true
      });

      return interaction.channel.send({
        content: safeTag.length > 0 ? safeTag : undefined,
        embeds: [announceEmbed],
        allowedMentions: { parse: ['users', 'roles'] }
      });
    }

    // Comando /emoji_add <nombre> <emoji>
    if (interaction.commandName === 'emoji_add') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageEmojisAndStickers)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        return interaction.reply({
          content: '❌ No tienes permisos para añadir emojis al servidor.',
          ephemeral: true
        });
      }

      const rawName = interaction.options.getString('nombre').trim();
      const rawEmoji = interaction.options.getString('emoji').trim();

      const emojiName = rawName.replace(/[^a-zA-Z0-9_]/g, '_');
      if (emojiName.length < 2 || emojiName.length > 32) {
        return interaction.reply({
          content: '❌ El nombre del emoji debe tener entre **2** y **32** caracteres válidos (`a-z`, `A-Z`, `0-9`, `_`).',
          ephemeral: true
        });
      }

      await interaction.deferReply({ ephemeral: true });

      let emojiSource = null;
      const customEmojiMatch = rawEmoji.match(/^<(a?):([a-zA-Z0-9_]+):(\d{15,22})>$/);

      if (customEmojiMatch) {
        const isAnimated = customEmojiMatch[1] === 'a';
        const emojiId = customEmojiMatch[3];
        emojiSource = `https://cdn.discordapp.com/emojis/${emojiId}.${isAnimated ? 'gif' : 'png'}?size=128&quality=lossless`;
      } else if (/^https?:\/\/\S+$/i.test(rawEmoji)) {
        emojiSource = rawEmoji;
      }

      if (!emojiSource) {
        return interaction.editReply({
          content: '❌ Debes introducir un emoji personalizado válido (ej. `<:nombre:123456789012345678>`) o una URL directa a una imagen.'
        });
      }

      try {
        const createdEmoji = await interaction.guild.emojis.create({
          attachment: emojiSource,
          name: emojiName,
          reason: `Añadido mediante /emoji_add por ${interaction.user.tag}`
        });

        return interaction.editReply({
          content: `✅ Emoji ${createdEmoji} añadido al servidor con el nombre \`:${createdEmoji.name}:\`.`
        });
      } catch (error) {
        console.error('Error en /emoji_add:', error);
        return interaction.editReply({
          content: '❌ No se pudo añadir el emoji. Comprueba que la imagen/emoji sea válido, no supere el límite de tamaño y que el bot tenga permiso **Gestionar emojis y stickers**.'
        });
      }
    }

    // Comando /setup-contadores
    if (interaction.commandName === 'setup-contadores') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        return interaction.reply({
          content: '❌ No tienes permisos para configurar los contadores.',
          ephemeral: true
        });
      }

      await interaction.deferReply({ ephemeral: true });

      try {
        const guild = interaction.guild;
        const { totalMembers, botsCount } = await getGuildCounts(guild);

        const category = await guild.channels.create({
          name: '📊 ESTADÍSTICAS',
          type: ChannelType.GuildCategory,
          position: 0,
          permissionOverwrites: [
            {
              id: guild.id,
              deny: [PermissionFlagsBits.Connect]
            }
          ]
        });

        await category.setPosition(0).catch(() => {});

        const totalVoiceChannel = await guild.channels.create({
          name: `👥 Miembros: ${totalMembers.toLocaleString()}`,
          type: ChannelType.GuildVoice,
          parent: category.id,
          permissionOverwrites: [
            {
              id: guild.id,
              deny: [PermissionFlagsBits.Connect]
            }
          ]
        });

        const botsVoiceChannel = await guild.channels.create({
          name: `🤖 Bots: ${botsCount.toLocaleString()}`,
          type: ChannelType.GuildVoice,
          parent: category.id,
          permissionOverwrites: [
            {
              id: guild.id,
              deny: [PermissionFlagsBits.Connect]
            }
          ]
        });

        serverCounters.set(guild.id, {
          categoryId: category.id,
          totalChannelId: totalVoiceChannel.id,
          botsChannelId: botsVoiceChannel.id
        });

        return interaction.editReply({
          content: `✅ Categoría ${category} creada arriba del todo con los canales de voz:\n• ${totalVoiceChannel}\n• ${botsVoiceChannel}`
        });
      } catch (error) {
        console.error('Error en /setup-contadores:', error);
        return interaction.editReply({
          content: '❌ No pude crear la categoría o los canales de contadores. Revisa que el bot tenga el permiso **Gestionar canales**.'
        });
      }
    }

    // Comando /help
    if (interaction.commandName === 'help') {
      const requesterTag = interaction.user?.tag || interaction.user?.username || 'Usuario';

      const COMMAND_SECTIONS = {
        general: new Set(['ip', 'estado', 'serverinfo', 'sugerencia', 'invites', 'encuesta-crear', 'afk']),
        tickets: new Set(['panel', 'ticket_rename', 'ticket_add', 'ticket_move', 'ticket_priority', 'ticket_transcript']),
        moderacion: new Set(['warn', 'unwarn', 'warns', 'mute', 'unmute', 'ban', 'unban', 'banip', 'lock', 'unlock', 'slowmode', 'slowmode-remove', 'purge', 'ss-info', 'top_semanal', 'top_mutes', 'leaderboard']),
        postulaciones: new Set(['postulaciones_staff-abrir', 'postulaciones_staff-cerrar', 'postulaciones_ssteam-abrir', 'postulaciones_ssteam-cerrar', 'postulacoones-abrir', 'postulacion-eliminar']),
        eventos: new Set(['video', 'directo', 'encuesta-cerrar']),
        admin: new Set(['sorteo-crear', 'sorteo-terminar', 'sorteo-reroll', 'sorteo-listar', 'reinicio', 'setup-contadores', 'panel-verificacion', 'canal-privado', 'emoji_add', 'say', 'boost'])
      };

      const buckets = {
        general: [],
        tickets: [],
        moderacion: [],
        postulaciones: [],
        eventos: [],
        admin: []
      };

      const appendLinesWithinLimit = (lines) => {
        const out = [];
        let len = 0;
        for (const line of lines) {
          if (len + line.length + 1 > 1000) break;
          out.push(line);
          len += line.length + 1;
        }
        return out.length > 0 ? out.join('\n') : '*Sin comandos en esta sección.*';
      };

      let totalCount = 0;
      for (const cmd of commands) {
        if (!cmd || cmd.name === 'help') continue;
        const line = `• **/${cmd.name}** — ${cmd.description || 'Sin descripción'}`;
        totalCount += 1;

        if (COMMAND_SECTIONS.general.has(cmd.name)) {
          buckets.general.push(line);
        } else if (COMMAND_SECTIONS.tickets.has(cmd.name)) {
          buckets.tickets.push(line);
        } else if (COMMAND_SECTIONS.moderacion.has(cmd.name)) {
          buckets.moderacion.push(line);
        } else if (COMMAND_SECTIONS.postulaciones.has(cmd.name)) {
          buckets.postulaciones.push(line);
        } else if (COMMAND_SECTIONS.eventos.has(cmd.name)) {
          buckets.eventos.push(line);
        } else {
          buckets.admin.push(line);
        }
      }

      const helpEmbed = new EmbedBuilder()
        .setTitle('📖 Lista de Comandos — TheronMc Network')
        .setDescription(
          `Aquí tienes todos los comandos activos del bot (**${totalCount}** en total), organizados por secciones.\n` +
          `*Todos los comandos son visibles, pero solo podrás ejecutar aquellos para los que tengas permiso.*`
        )
        .setColor(0x5865F2)
        .addFields(
          {
            name: `👥 Comandos Generales — Todos (${buckets.general.length})`,
            value: appendLinesWithinLimit(buckets.general),
            inline: false
          },
          {
            name: `🎫 Tickets — Staff (${buckets.tickets.length})`,
            value: appendLinesWithinLimit(buckets.tickets),
            inline: false
          },
          {
            name: `🛡️ Moderación — Staff (${buckets.moderacion.length})`,
            value: appendLinesWithinLimit(buckets.moderacion),
            inline: false
          },
          {
            name: `📝 Postulaciones y SS Team — Solo Manual (${buckets.postulaciones.length})`,
            value: appendLinesWithinLimit(buckets.postulaciones),
            inline: false
          },
          {
            name: `🎉 Sorteos, Encuestas y Anuncios — Staff / Media (${buckets.eventos.length})`,
            value: appendLinesWithinLimit(buckets.eventos),
            inline: false
          },
          {
            name: `⚙️ Administración y Configuración (${buckets.admin.length})`,
            value: appendLinesWithinLimit(buckets.admin),
            inline: false
          }
        )
        .setFooter({ text: `Solicitado por ${requesterTag} • TheronMc Network` })
        .setTimestamp();

      return interaction.reply({ embeds: [helpEmbed], ephemeral: true });
    }

    // Comando /canal-privado
    if (interaction.commandName === 'canal-privado') {
      const targetChannel = interaction.options.getChannel('canal');
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasPermission) {
        return interaction.reply({
          content: '❌ No tienes permisos para usar este comando.',
          ephemeral: true
        });
      }

      if (!targetChannel || !targetChannel.permissionOverwrites) {
        return interaction.reply({
          content: '❌ Selecciona un canal válido al que se le puedan editar permisos.',
          ephemeral: true
        });
      }

      await interaction.deferReply({ ephemeral: true });

      try {
        await targetChannel.permissionOverwrites.edit(interaction.guild.id, {
          ViewChannel: false
        });

        await targetChannel.permissionOverwrites.edit(VERIFY_ROLE_ID, {
          ViewChannel: true
        });

        return interaction.editReply({
          content: `🔒 El canal ${targetChannel} ahora es privado: **@everyone** no puede verlo y el rol <@&${VERIFY_ROLE_ID}> sí.`
        });
      } catch (error) {
        console.error('Error en /canal-privado:', error);
        return interaction.editReply({
          content: '❌ No pude actualizar los permisos del canal. Revisa que el bot tenga el permiso **Gestionar canales** y esté por encima del rol en jerarquía.'
        });
      }
    }

    // Comando /panel-verificacion
    if (interaction.commandName === 'panel-verificacion') {
      const verifyEmbed = new EmbedBuilder()
        .setTitle('✅ VERIFICACIÓN')
        .setDescription(
          '¡Bienvenido a **TheronMc Network**!\n\n' +
          'Pulsa el botón **Verificar** de abajo para recibir tu rol de verificado y acceder al resto del servidor.'
        )
        .setColor(0x57F287)
        .setFooter({ text: 'TheronMc Network • Sistema de Verificación' });

      const verifyButton = new ButtonBuilder()
        .setCustomId('verify_user_role')
        .setLabel('Verificar')
        .setStyle(ButtonStyle.Success)
        .setEmoji('✅');

      const verifyRow = new ActionRowBuilder().addComponents(verifyButton);

      await interaction.reply({ content: '✅ Panel de verificación enviado.', ephemeral: true });
      return interaction.channel.send({ embeds: [verifyEmbed], components: [verifyRow] });
    }

    // Comando /sugerencia
    if (interaction.commandName === 'sugerencia') {
      const suggestionText = interaction.options.getString('texto').trim();
      const targetChannel = interaction.guild.channels.cache.get(SUGGESTIONS_CHANNEL_ID)
        || await interaction.guild.channels.fetch(SUGGESTIONS_CHANNEL_ID).catch(() => null);

      if (!targetChannel || !targetChannel.isTextBased()) {
        return interaction.reply({
          content: '❌ El canal de sugerencias no está configurado correctamente. Revisa `SUGGESTIONS_CHANNEL_ID`.',
          ephemeral: true
        });
      }

      const embed = buildSuggestionEmbed({
        author: interaction.user,
        suggestionText,
        upCount: 0,
        downCount: 0,
        status: '⏳ Pendiente',
        color: 0x5865F2
      });

      const row = buildSuggestionButtons(0, 0, false);

      const sentMsg = await targetChannel.send({ embeds: [embed], components: [row] }).catch(() => null);
      if (!sentMsg) {
        return interaction.reply({
          content: '❌ No pude enviar la sugerencia al canal de sugerencias.',
          ephemeral: true
        });
      }

      suggestionVotes.set(sentMsg.id, {
        upvotes: new Set(),
        downvotes: new Set()
      });

      return interaction.reply({
        content: `✅ Tu sugerencia ha sido enviada en ${targetChannel}.`,
        ephemeral: true
      });
    }

    // Comando /encuesta-crear
    if (interaction.commandName === 'encuesta-crear') {
      const title = interaction.options.getString('titulo').trim();
      const timeStr = interaction.options.getString('tiempo').trim();
      const durationMs = parsePollDuration(timeStr);

      if (!durationMs) {
        return interaction.reply({
          content: '❌ Tiempo inválido. Usa un formato como `30s`, `15m`, `2h` o `1d` (máximo `7d`).',
          ephemeral: true
        });
      }

      const options = [];
      for (let i = 1; i <= 20; i++) {
        const val = interaction.options.getString(`opcion${i}`);
        if (val && val.trim().length > 0) {
          options.push(val.trim().slice(0, 100));
        }
      }

      if (options.length < 1 || options.length > 20) {
        return interaction.reply({
          content: '❌ Debes proporcionar entre **1** y **20** opciones.',
          ephemeral: true
        });
      }

      const endsAt = Date.now() + durationMs;
      const pollData = {
        guildId: interaction.guild.id,
        channelId: interaction.channel.id,
        authorId: interaction.user.id,
        authorTag: interaction.user.tag,
        title: title.slice(0, 200),
        options,
        votes: new Map(),
        endsAt,
        timeoutId: null
      };

      const initialEmbed = buildPollEmbed(pollData, false);
      const tempComponents = buildPollComponents('pending', options.length, false);

      await interaction.reply({ content: '✅ Encuesta creada.', ephemeral: true });
      const sentMessage = await interaction.channel.send({
        embeds: [initialEmbed],
        components: tempComponents
      }).catch(() => null);

      if (!sentMessage) {
        return interaction.followUp({
          content: '❌ No se pudo publicar la encuesta en este canal.',
          ephemeral: true
        });
      }

      const realComponents = buildPollComponents(sentMessage.id, options.length, false);
      await sentMessage.edit({ embeds: [initialEmbed], components: realComponents }).catch(() => {});

      pollData.timeoutId = setTimeout(() => {
        finalizePoll(sentMessage.id);
      }, durationMs);

      activePolls.set(sentMessage.id, pollData);
      return;
    }

    // Comando /encuesta-cerrar
    if (interaction.commandName === 'encuesta-cerrar') {
      const hasRole = interaction.member?.roles?.cache?.has(REQUIRED_ROLE_ID)
        || interaction.member?.roles?.cache?.has(STAFF_ROLE_ID)
        || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);

      if (!hasRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para cerrar encuestas.',
          ephemeral: true
        });
      }

      const providedId = interaction.options.getString('mensaje_id')?.trim();
      let targetPollId = null;
      let pollData = null;

      if (providedId) {
        if (activePolls.has(providedId)) {
          targetPollId = providedId;
          pollData = activePolls.get(providedId);
        } else {
          return interaction.reply({
            content: '❌ No se encontró ninguna encuesta activa con ese ID de mensaje (o ya finalizó).',
            ephemeral: true
          });
        }
      } else {
        for (const [msgId, data] of Array.from(activePolls.entries()).reverse()) {
          if (data.channelId === interaction.channel.id) {
            targetPollId = msgId;
            pollData = data;
            break;
          }
        }

        if (!pollData) {
          for (const [msgId, data] of Array.from(activePolls.entries()).reverse()) {
            if (data.guildId === interaction.guild.id) {
              targetPollId = msgId;
              pollData = data;
              break;
            }
          }
        }
      }

      if (!pollData || !targetPollId) {
        return interaction.reply({
          content: '❌ No hay ninguna encuesta activa para cerrar.',
          ephemeral: true
        });
      }

      const isAuthor = pollData.authorId === interaction.user.id;
      if (!isAuthor && !hasRole) {
        return interaction.reply({
          content: '❌ Solo el creador de la encuesta o el staff autorizado puede cerrarla.',
          ephemeral: true
        });
      }

      await finalizePoll(targetPollId);
      return interaction.reply({
        content: `✅ Encuesta **${pollData.title}** cerrada y resultados publicados.`,
        ephemeral: true
      });
    }

    if (
      interaction.commandName === 'postulaciones_staff-abrir' ||
      interaction.commandName === 'postulaciones_ssteam-abrir' ||
      interaction.commandName === 'postulacoones-abrir'
    ) {
      const appType = interaction.commandName === 'postulaciones_ssteam-abrir' ? 'ssteam' : 'staff';
      const cfg = getApplicationTypeConfig(appType);
      const panelKey = `${interaction.guild.id}:${appType}`;
      const existingPanel = applicationPanels.get(panelKey);
      const openEmbed = buildOpenApplicationPanelEmbed(appType);
      const openRow = buildOpenApplicationPanelRow(appType);

      if (existingPanel && existingPanel.isOpen === false) {
        const targetChannel = await interaction.guild.channels.fetch(existingPanel.channelId).catch(() => null);
        const panelMessage = targetChannel
          ? await targetChannel.messages.fetch(existingPanel.messageId).catch(() => null)
          : null;

        if (panelMessage) {
          await panelMessage.edit({ embeds: [openEmbed], components: [openRow] });
          applicationPanels.set(panelKey, {
            channelId: panelMessage.channel.id,
            messageId: panelMessage.id,
            isOpen: true
          });
          return interaction.reply({ content: `✅ Se han reabierto las postulaciones de **${cfg.label}** en el mismo mensaje.`, ephemeral: true });
        }
      }

      await interaction.reply({ content: `✅ Panel de postulaciones de **${cfg.label}** enviado.`, ephemeral: true });
      const sentMessage = await interaction.channel.send({ embeds: [openEmbed], components: [openRow] });

      applicationPanels.set(panelKey, {
        channelId: sentMessage.channel.id,
        messageId: sentMessage.id,
        isOpen: true
      });
      return;
    }

    if (
      interaction.commandName === 'postulaciones_staff-cerrar' ||
      interaction.commandName === 'postulaciones_ssteam-cerrar'
    ) {
      const appType = interaction.commandName === 'postulaciones_ssteam-cerrar' ? 'ssteam' : 'staff';
      const cfg = getApplicationTypeConfig(appType);
      const panelKey = `${interaction.guild.id}:${appType}`;
      const panelInfo = applicationPanels.get(panelKey);

      if (!panelInfo) {
        return interaction.reply({
          content: `❌ No hay ningún panel de postulaciones de **${cfg.label}** registrado.`,
          ephemeral: true
        });
      }

      const targetChannel = await interaction.guild.channels.fetch(panelInfo.channelId).catch(() => null);
      const panelMessage = targetChannel
        ? await targetChannel.messages.fetch(panelInfo.messageId).catch(() => null)
        : null;

      if (!panelMessage) {
        applicationPanels.delete(panelKey);
        return interaction.reply({
          content: `❌ No se encontró el mensaje de postulaciones de **${cfg.label}** para editarlo.`,
          ephemeral: true
        });
      }

      const closedEmbed = new EmbedBuilder()
        .setTitle(cfg.closedTitle)
        .setDescription(cfg.closedDescription)
        .setColor(0xED4245)
        .setFooter({ text: `TheronMc Network • Cerradas por ${interaction.user.tag}` })
        .setTimestamp();

      const disabledButton = new ButtonBuilder()
        .setCustomId(cfg.openButtonId)
        .setLabel(`Postulaciones ${cfg.label} cerradas`)
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('🔒')
        .setDisabled(true);

      const disabledRow = new ActionRowBuilder().addComponents(disabledButton);

      await panelMessage.edit({ embeds: [closedEmbed], components: [disabledRow] });
      applicationPanels.set(panelKey, {
        channelId: panelMessage.channel.id,
        messageId: panelMessage.id,
        isOpen: false
      });

      return interaction.reply({
        content: `✅ Se ha actualizado el mensaje indicando que las postulaciones de **${cfg.label}** están cerradas.`,
        ephemeral: true
      });
    }

    if (interaction.commandName === 'postulacion-eliminar') {
      const channel = interaction.channel;
      const isAppChannel = channelApplicationData.has(channel.id) ||
        Array.from(activeApplications.values()).some(a => a.channelId === channel.id) ||
        (channel.name && channel.name.startsWith('postulacion-'));

      if (!isAppChannel) {
        return interaction.reply({
          content: '❌ Este comando solo se puede usar dentro de un canal de postulación.',
          ephemeral: true
        });
      }

      await interaction.reply({ content: '🗑️ Eliminando postulación y enviando log...' });

      const storedData = channelApplicationData.get(channel.id);
      let applicantId = storedData?.userId || null;
      let answers = storedData?.answers || [];
      let appType = storedData?.appType || 'staff';

      if (!applicantId) {
        for (const [uid, session] of activeApplications.entries()) {
          if (session.channelId === channel.id) {
            applicantId = uid;
            answers = session.answers;
            appType = session.appType || 'staff';
            activeApplications.delete(uid);
            break;
          }
        }
      } else if (activeApplications.get(applicantId)?.channelId === channel.id) {
        activeApplications.delete(applicantId);
      }

      if (!applicantId) {
        const overwriteApplicant = channel.permissionOverwrites.cache.find(
          ow => ow.type === 1 && ow.id !== interaction.client.user.id
        );
        if (overwriteApplicant) applicantId = overwriteApplicant.id;
      }

      const applicantUser = applicantId
        ? await client.users.fetch(applicantId).catch(() => null)
        : null;

      const cfg = getApplicationTypeConfig(appType);

      let transcriptText = `=== LOG DE POSTULACIÓN (${cfg.label}): #${channel.name} ===\n`;
      transcriptText += `Postulante: ${applicantUser ? `${applicantUser.tag} (${applicantUser.id})` : (applicantId || 'Desconocido')}\n`;
      transcriptText += `Eliminada por: ${interaction.user.tag} (${interaction.user.id})\n`;
      transcriptText += `Fecha: ${new Date().toISOString()}\n\n`;

      if (answers.length > 0) {
        transcriptText += `--- RESPUESTAS ---\n`;
        answers.forEach((ans, idx) => {
          transcriptText += `${idx + 1}. ${cfg.questions[idx] || 'Pregunta'}\nRespuesta: ${ans || '(vacío)'}\n\n`;
        });
      }

      const fetchedMessages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
      if (fetchedMessages && fetchedMessages.size > 0) {
        transcriptText += `--- MENSAJES DEL CANAL ---\n`;
        const ordered = Array.from(fetchedMessages.values()).reverse();
        for (const m of ordered) {
          transcriptText += `[${new Date(m.createdTimestamp).toLocaleString()}] ${m.author.tag}: ${m.content || ''}\n`;
        }
      }

      const logChannel = await interaction.guild.channels.fetch(APPLICATION_LOGS_CHANNEL_ID).catch(() => null);
      if (logChannel) {
        const logEmbed = new EmbedBuilder()
          .setTitle(`🗑️ Postulación ${cfg.label} Eliminada`)
          .setColor(0xED4245)
          .addFields(
            { name: '📌 Canal', value: `\`#${channel.name}\``, inline: true },
            { name: '👤 Postulante', value: applicantUser ? `${applicantUser} (\`${applicantUser.tag}\`)` : (applicantId ? `<@${applicantId}>` : 'Desconocido'), inline: true },
            { name: '🛡️ Eliminada por', value: `${interaction.user} (\`${interaction.user.tag}\`)`, inline: true },
            { name: '📝 Preguntas respondidas', value: `${answers.length}/${cfg.questions.length}`, inline: true }
          )
          .setTimestamp();

        const attachment = new AttachmentBuilder(Buffer.from(transcriptText, 'utf-8'), {
          name: `log-${channel.name}.txt`
        });

        await logChannel.send({ embeds: [logEmbed], files: [attachment] }).catch(() => {});
      }

      channelApplicationData.delete(channel.id);
      for (const [key, val] of completedApplications.entries()) {
        if (val.channelId === channel.id) {
          completedApplications.delete(key);
        }
      }

      setTimeout(() => {
        channel.delete().catch(() => {});
      }, 2000);
      return;
    }

    if (interaction.commandName === 'panel') {
      const embed = new EmbedBuilder()
        .setTitle('CENTRO DE SOPORTE')
        .setDescription(
          '¡Bienvenido al centro de asistencia de TheronMc!\n\n' +
          'Nuestro equipo está listo para ayudarte. Selecciona la categoría que mejor se adapte a tu necesidad en el menú desplegable de abajo.\n\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
          '👑 **Categorías disponibles**\n' +
          '❓ **Soporte:** Dudas, consultas o ayuda sobre cualquier tema del servidor.\n' +
          '⚠️ **Bugs:** Errores técnicos, fallos o problemas dentro del servidor.\n' +
          '📢 **Reportes:** Jugadores tóxicos, hackers o comportamiento indebido.\n' +
          '☠️ **Revives:** Solicita tu rollback\n' +
          '📷 **Media:** Postulaciones para creadores de contenido.\n' +
          '⏰ **Apelación:** Solicita una revisión si consideras que tu sanción fue injusta.\n' +
          '📨 **Postulación:** Solicita información sobre postulaciones.\n\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
          '## Reglas importantes\n' +
          '- Sé paciente, el staff responderá pronto.\n' +
          '- No menciones excesivamente al personal.\n' +
          '- Proporciona pruebas claras (Capturas/Videos).\n' +
          '- No abrir ticket sin motivo.'
        )
        .setColor(0x0099FF)
        .setFooter({ text: 'TheronMc Network • Sistema de Tickets' });

      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId('ticket_select')
        .setPlaceholder('Selecciona el motivo de tu ticket...')
        .addOptions([
          { label: 'Soporte', description: 'Dudas, consultas o ayuda general', value: 'soporte', emoji: '❓' },
          { label: 'Bugs', description: 'Errores técnicos o fallos dentro del servidor', value: 'bugs', emoji: '⚠️' },
          { label: 'Reportes', description: 'Jugadores tóxicos, hackers o comportamiento indebido', value: 'reportes', emoji: '📢' },
          { label: 'Revives', description: 'Solicita tu rollback', value: 'revives', emoji: '☠️' },
          { label: 'Media', description: 'Postulaciones para creadores de contenido', value: 'media', emoji: '📷' },
          { label: 'Apelación', description: 'Revisión si consideras que tu sanción fue injusta', value: 'apelacion', emoji: '⏰' },
          { label: 'Postulación', description: 'Solicita información sobre postulaciones', value: 'postulacion', emoji: '📨' },
        ]);

      const row = new ActionRowBuilder().addComponents(selectMenu);

      await interaction.reply({ content: 'Panel enviado con éxito.', ephemeral: true });
      await interaction.channel.send({ embeds: [embed], components: [row] });
    }

    // Comando /serverinfo
    if (interaction.commandName === 'serverinfo') {
      await interaction.deferReply();
      const guild = interaction.guild;

      await guild.members.fetch().catch(() => {});
      const owner = await guild.fetchOwner().catch(() => null);

      const totalMembers = guild.memberCount;
      const cachedMembers = guild.members.cache;
      const botsCount = cachedMembers.filter(m => m.user.bot).size;
      const humansCount = Math.max(0, totalMembers - botsCount);

      const channels = guild.channels.cache;
      const textChannels = channels.filter(c => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement).size;
      const voiceChannels = channels.filter(c => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice).size;
      const categoriesCount = channels.filter(c => c.type === ChannelType.GuildCategory).size;

      const rolesCount = guild.roles.cache.size;
      const emojisCount = guild.emojis.cache.size;
      const boostCount = guild.premiumSubscriptionCount || 0;
      const boostTier = guild.premiumTier;

      const tierNames = {
        0: 'Nivel 0 (Sin nivel)',
        1: 'Nivel 1',
        2: 'Nivel 2',
        3: 'Nivel 3'
      };

      const serverEmbed = new EmbedBuilder()
        .setTitle(`📊 Información de ${guild.name}`)
        .setThumbnail(guild.iconURL({ dynamic: true, size: 512 }))
        .setColor(0x5865F2)
        .addFields(
          { name: '🆔 ID del Servidor', value: `\`${guild.id}\``, inline: true },
          { name: '👑 Dueño', value: owner ? `${owner.user} (\`${owner.user.tag}\`)` : 'Desconocido', inline: true },
          { name: '📅 Creado el', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>\n(<t:${Math.floor(guild.createdTimestamp / 1000)}:R>)`, inline: true },
          {
            name: `👥 Miembros (${totalMembers.toLocaleString()})`,
            value: `👤 **Humanos:** ${humansCount.toLocaleString()}\n🤖 **Bots:** ${botsCount.toLocaleString()}`,
            inline: true
          },
          {
            name: '🚀 Boosts del Servidor',
            value: `💎 **Boosts:** ${boostCount}\n🏆 **Nivel:** ${tierNames[boostTier] ?? `Nivel ${boostTier}`}`,
            inline: true
          },
          {
            name: `💬 Canales (${textChannels + voiceChannels})`,
            value: `📝 **Texto:** ${textChannels}\n🔊 **Voz:** ${voiceChannels}\n📁 **Categorías:** ${categoriesCount}`,
            inline: true
          },
          { name: '🏷️ Roles', value: `${rolesCount}`, inline: true },
          { name: '😄 Emojis', value: `${emojisCount}`, inline: true },
          { name: '🛡️ Nivel de Verificación', value: `${guild.verificationLevel}`, inline: true }
        )
        .setFooter({ text: `Solicitado por ${interaction.user.tag}` })
        .setTimestamp();

      if (guild.bannerURL()) {
        serverEmbed.setImage(guild.bannerURL({ size: 1024 }));
      }

      return interaction.editReply({ embeds: [serverEmbed] });
    }

    // Comando /ban
    if (interaction.commandName === 'ban') {
      const targetUser = interaction.options.getUser('usuario');
      const razon = interaction.options.getString('razon') || 'Sin razón especificada';

      if (!interaction.member.permissions.has(PermissionFlagsBits.BanMembers)) {
        return interaction.reply({ content: '❌ No tienes permisos para banear usuarios.', ephemeral: true });
      }

      try {
        await safeSendDM(targetUser, {
          content: `🔨 Has sido baneado de **${interaction.guild.name}**.\n- **Razón:** ${razon}`
        }, interaction.guild);

        await interaction.guild.members.ban(targetUser.id, { reason: `${razon} - Ejecutado por ${interaction.user.tag}` });

        const banEmbed = new EmbedBuilder()
          .setTitle('🔨 Usuario Baneado')
          .setColor(0x990000)
          .addFields(
            { name: '👤 Usuario', value: `${targetUser} (\`${targetUser.tag}\`)`, inline: true },
            { name: '🛡️ Moderador', value: `${interaction.user}`, inline: true },
            { name: '📄 Razón', value: razon, inline: false }
          )
          .setTimestamp();

        await interaction.reply({ content: `✅ Se ha baneado a **${targetUser.tag}** correctamente.`, ephemeral: true });
        const logsChannel = interaction.guild.channels.cache.get(LOGS_CHANNEL_ID);
        if (logsChannel) await logsChannel.send({ embeds: [banEmbed] });
      } catch (error) {
        await interaction.reply({ content: '❌ No se pudo banear al usuario.', ephemeral: true });
      }
    }

    // Comando /unban
    if (interaction.commandName === 'unban') {
      const userId = interaction.options.getString('userid');

      if (!interaction.member.permissions.has(PermissionFlagsBits.BanMembers)) {
        return interaction.reply({ content: '❌ No tienes permisos para desbanear usuarios.', ephemeral: true });
      }

      try {
        await interaction.guild.members.unban(userId);
        await interaction.reply({ content: `✅ Se ha desbaneado correctamente al usuario con ID: \`${userId}\`.`, ephemeral: true });
      } catch (error) {
        await interaction.reply({ content: '❌ No se pudo desbanear. Comprueba que la ID sea correcta y el usuario esté banneado.', ephemeral: true });
      }
    }

    // Comando /mute
    if (interaction.commandName === 'mute') {
      const targetUser = interaction.options.getUser('usuario');
      const tiempoStr = interaction.options.getString('tiempo');
      const razon = interaction.options.getString('razon') || 'Sin razón especificada';

      if (!interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
        return interaction.reply({ content: '❌ No tienes permisos para mutear usuarios.', ephemeral: true });
      }

      const durationMs = parseDuration(tiempoStr);
      if (!durationMs) {
        return interaction.reply({ content: '❌ Formato de tiempo inválido. Usa valores como `30m`, `1h` o `2d`.', ephemeral: true });
      }

      try {
        const member = await interaction.guild.members.fetch(targetUser.id);
        await member.timeout(durationMs, `${razon} - Ejecutado por ${interaction.user.tag}`);

        await safeSendDM(targetUser, {
          content: `⚠️ Has sido silenciado en **${interaction.guild.name}**.\n- **Duración:** ${tiempoStr}\n- **Motivo:** ${razon}`
        }, interaction.guild);

        const mutesData = loadJsonFile(MUTES_STATS_FILE);
        const staffId = interaction.user.id;
        mutesData.semanal[staffId] = (mutesData.semanal[staffId] || 0) + 1;
        mutesData.mensual[staffId] = (mutesData.mensual[staffId] || 0) + 1;
        saveJsonFile(MUTES_STATS_FILE, mutesData);

        await interaction.reply({ content: `✅ Se ha silenciado a **${targetUser.tag}** durante **${tiempoStr}**.`, ephemeral: true });
      } catch (error) {
        await interaction.reply({ content: '❌ No se pudo aplicar el mute.', ephemeral: true });
      }
    }

    // Comando /unmute
    if (interaction.commandName === 'unmute') {
      const targetUser = interaction.options.getUser('usuario');

      if (!interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
        return interaction.reply({ content: '❌ No tienes permisos.', ephemeral: true });
      }

      try {
        const member = await interaction.guild.members.fetch(targetUser.id);
        await member.timeout(null, `Desmutear por ${interaction.user.tag}`);
        await interaction.reply({ content: `✅ Se ha quitado el silencio a **${targetUser.tag}** correctamente.`, ephemeral: true });
      } catch (error) {
        await interaction.reply({ content: '❌ No se pudo desmutear al usuario.', ephemeral: true });
      }
    }

    // Comando /top_semanal
    if (interaction.commandName === 'top_semanal') {      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({
          content: '❌ Solo el staff puede usar este comando.',
          ephemeral: true
        });
      }

      const ticketsData = loadJsonFile(STATS_FILE);
      const sorted = Object.entries(ticketsData.semanal).sort((a, b) => b[1] - a[1]);

      let description = '';
      if (sorted.length === 0) {
        description = 'Aún no hay registros de tickets reclamados esta semana.';
      } else {
        sorted.slice(0, 10).forEach(([userId, count], index) => {
          const medals = ['🥇', '🥈', '🥉'];
          const rank = medals[index] || `**#${index + 1}**`;
          description += `${rank} <@${userId}> — **${count}** tickets\n`;
        });
      }

      const topEmbed = new EmbedBuilder()
        .setTitle('📊 Top Semanal de Tickets Reclamados')
        .setDescription(description)
        .setColor(0xFFD700)
        .setTimestamp();

      return interaction.reply({ embeds: [topEmbed] });
    }

    // Comando /top_mutes
    if (interaction.commandName === 'top_mutes') {      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({
          content: '❌ Solo el staff puede usar este comando.',
          ephemeral: true
        });
      }

      const mutesData = loadJsonFile(MUTES_STATS_FILE);
      const sorted = Object.entries(mutesData.semanal).sort((a, b) => b[1] - a[1]);

      let description = '';
      if (sorted.length === 0) {
        description = 'Aún no hay registros de mutes realizados esta semana.';
      } else {
        sorted.slice(0, 10).forEach(([userId, count], index) => {
          const medals = ['🥇', '🥈', '🥉'];
          const rank = medals[index] || `**#${index + 1}**`;
          description += `${rank} <@${userId}> — **${count}** mutes\n`;
        });
      }

      const topEmbed = new EmbedBuilder()
        .setTitle('📊 Top Semanal de Mutes')
        .setDescription(description)
        .setColor(0xED4245)
        .setTimestamp();

      return interaction.reply({ embeds: [topEmbed] });
    }

    // Comando /leaderboard
    if (interaction.commandName === 'leaderboard') {      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({
          content: '❌ Solo el staff puede usar este comando.',
          ephemeral: true
        });
      }

      const periodo = interaction.options.getString('periodo');

      const ticketsData = loadJsonFile(STATS_FILE)[periodo] || {};
      const mutesData = loadJsonFile(MUTES_STATS_FILE)[periodo] || {};

      const sortedTickets = Object.entries(ticketsData).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const sortedMutes = Object.entries(mutesData).sort((a, b) => b[1] - a[1]).slice(0, 10);

      let ticketsText = sortedTickets.length ? sortedTickets.map(([id, count], i) => `**#${i + 1}** <@${id}> — **${count}** tickets`).join('\n') : 'Sin registros';
      let mutesText = sortedMutes.length ? sortedMutes.map(([id, count], i) => `**#${i + 1}** <@${id}> — **${count}** mutes`).join('\n') : 'Sin registros';

      const boardEmbed = new EmbedBuilder()
        .setTitle(`🏆 Leaderboard General de Staff (${periodo.toUpperCase()})`)
        .addFields(
          { name: '🎫 Top Tickets', value: ticketsText, inline: false },
          { name: '🔇 Top Mutes', value: mutesText, inline: false }
        )
        .setColor(0x0099FF)
        .setTimestamp();

      return interaction.reply({ embeds: [boardEmbed] });
    }

    // Comando /reinicio
    if (interaction.commandName === 'reinicio') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({ content: '❌ Solo un Administrador puede reiniciar contadores.', ephemeral: true });
      }

      const tipo = interaction.options.getString('tipo');
      const periodo = interaction.options.getString('periodo');

      const targetFile = tipo === 'tickets' ? STATS_FILE : MUTES_STATS_FILE;
      const currentData = loadJsonFile(targetFile);

      currentData[periodo] = {};
      saveJsonFile(targetFile, currentData);

      return interaction.reply({ content: `🔄 Se ha reiniciado correctamente el contador de **${tipo}** (${periodo}).`, ephemeral: true });
    }

    // Comando /say
    if (interaction.commandName === 'say') {
      const mensaje = interaction.options.getString('mensaje');
      await interaction.channel.send(mensaje);
      return interaction.reply({ content: '✅ Mensaje enviado.', ephemeral: true });
    }

    // Comando /banip
    if (interaction.commandName === 'banip') {
      const targetUser = interaction.options.getUser('usuario');
      const razon = interaction.options.getString('razon') || 'Sin razón especificada';

      try {
        await safeSendDM(targetUser, {
          content: `🚨 Has sido baneado de **${interaction.guild.name}**.\n- **Razón:** ${razon}`
        }, interaction.guild);

        await interaction.guild.members.ban(targetUser.id, { reason: `[BAN IP SIMULADO] ${razon}` });
        const embed = new EmbedBuilder()
          .setTitle('🚨 Baneo por IP Ejecutado')
          .setColor(0xFF0000)
          .addFields(
            { name: '👤 Usuario', value: `${targetUser} (\`${targetUser.tag}\`)`, inline: true },
            { name: '🛡️ Moderador', value: `${interaction.user}`, inline: true },
            { name: '📄 Razón', value: razon, inline: false }
          )
          .setTimestamp();

        const logsChannel = interaction.guild.channels.cache.get(LOGS_CHANNEL_ID);
        if (logsChannel) await logsChannel.send({ embeds: [embed] });

        return interaction.reply({ content: `✅ Se ha aplicado el baneo por IP simulado a **${targetUser.tag}**.`, ephemeral: true });
      } catch (err) {
        return interaction.reply({ content: '❌ Error al ejecutar el baneo por IP.', ephemeral: true });
      }
    }

    // Comando /ip
    if (interaction.commandName === 'ip') {
      const ipEmbed = new EmbedBuilder()
        .setTitle('🌐 Conexión a TheronMc Network')
        .setDescription(
          '¡Conéctate ahora mismo a nuestro servidor de Minecraft y disfruta de la mejor experiencia de juego!\n\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
          `<:Theronmc:1535046480753074266> **IP del Servidor:** \`${MINECRAFT_SERVER_IP}\`\n` +
          '<:bd:1519706909391982645> **Puerto Bedrock :** `19133`\n' +
          '🧩 **Versiones compatibles:** `1.16x - 1.21x`\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━'
        )
        .setColor(0x5865F2)
        .setFooter({ text: 'TheronMc Network • ¡Diviértete al máximo!' })
        .setTimestamp();

      const tiendaButton = new ButtonBuilder()
        .setLabel('TIENDA')
        .setURL('https://theronmcc.tebex.io/')
        .setStyle(ButtonStyle.Link)
        .setEmoji('🛒');

      const row = new ActionRowBuilder().addComponents(tiendaButton);

      return interaction.reply({ embeds: [ipEmbed], components: [row] });
    }

    // Comando /boost
    if (interaction.commandName === 'boost') {
      const boostEmbed = new EmbedBuilder()
        .setDescription(
          '## <:Love:1528813990078054540> ** ¡RECOMPENSAS POR BOOST!**\n\n' +
          '<:info2:1528825404117356744> **Aviso importante:** Estos rangos tienen una duración de **15 días** y son exclusivos para boosters activos. Si retiras el boost antes de que finalice dicho periodo tras haber reclamado tu recompensa, serás sancionado gravemente en el servidor.\n\n' +
          '<:Love:1528813990078054540> **x1 Boost** ➔ Rango **POSEIDON** *(15 días)*\n' +
          '<:Love:1528813990078054540> **x2 Boost** ➔ Rango **THERON** *(15 días)*\n' +
          '<:Love:1528813990078054540> **x4 Boost** ➔ Rango **THERON+** *(15 días)*\n' +
          '<:Love:1528813990078054540> **x6 Boost** ➔ Rango **THERON+** + **Kit Paga** *(15 días)*\n\n' +
          '✨ *Además, obtendrás automáticamente un rol/tag exclusivo de Booster en nuestro Discord.*\n\n' +
          '---\n\n' +
          '## 📌 ¿CÓMO RECLAMAR TU RANGO?\n' +
          'Una vez hayas boosteado el servidor, simplemente abre un [**ticket**](https://discord.com/channels/1261717989279928350/1451279863255142420) de soporte para que el staff pueda entregarte tu recompensa.\n\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
          `<:Theronmc:1535046480753074266> **IP Java:** \`${MINECRAFT_SERVER_IP}\` \n` +
          '<:bd:1519706909391982645> **Puerto Bedrock:** `1933` \n' +
          '<:tienda:1452663298204897372> ** https://theronmcc.tebex.io/**\n' +
          '━━━━━━━━━━━━━━━━━━━━━━━━━'
        )
        .setColor(0xFF73FA);

      await interaction.reply({ content: '✅ Mensaje de boost enviado con éxito.', ephemeral: true });
      return interaction.channel.send({ content: '@everyone', embeds: [boostEmbed] });
    }

    // Comando /estado
    if (interaction.commandName === 'estado') {
      await interaction.deferReply();
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(MINECRAFT_API_URL, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!res.ok) {
          return interaction.editReply('❌ No se pudo consultar el estado del servidor en este momento.');
        }

        const data = await res.json();
        const online = Boolean(data && data.online === true);
        const playersOnline = online && data.players ? (data.players.online ?? 0) : 0;
        const playersMax = online && data.players ? (data.players.max ?? 0) : 0;
        const versionText = online && data.version ? (data.version.name_clean || data.version.name_raw || '1.16x - 1.21x') : 'N/D';
        const motdClean = online && data.motd && Array.isArray(data.motd.clean)
          ? data.motd.clean.join('\n').trim()
          : 'Sin MOTD disponible';

        const statusEmbed = new EmbedBuilder()
          .setTitle(`🎮 Estado de ${MINECRAFT_SERVER_IP}`)
          .setColor(online ? 0x57F287 : 0xED4245)
          .addFields(
            { name: '📡 Estado', value: online ? '🟢 **ONLINE**' : '🔴 **OFFLINE**', inline: true },
            { name: '👥 Jugadores', value: online ? `**${playersOnline}** / **${playersMax}**` : '0 / 0', inline: true },
            { name: '🧩 Versión', value: `\`${versionText}\``, inline: true },
            { name: '📝 MOTD', value: `\`\`\`${motdClean.slice(0, 900)}\`\`\``, inline: false }
          )
          .setFooter({ text: `IP: ${MINECRAFT_SERVER_IP}:${MINECRAFT_SERVER_PORT}` })
          .setTimestamp();

        return interaction.editReply({ embeds: [statusEmbed] });
      } catch (err) {
        console.error('Error en /estado:', err);
        return interaction.editReply('❌ Error al conectar con la API de estado de Minecraft.');
      }
    }

    // Comando /slowmode
    if (interaction.commandName === 'slowmode') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasPermission) {
        return interaction.reply({ content: '❌ No tienes permisos para cambiar el modo lento.', ephemeral: true });
      }

      const segundos = interaction.options.getInteger('segundos');
      try {
        await interaction.channel.setRateLimitPerUser(segundos, `Configurado por ${interaction.user.tag}`);
        const msg = segundos === 0
          ? `✅ Modo lento desactivado en ${interaction.channel}.`
          : `⏱️ Modo lento establecido en **${segundos}s** en ${interaction.channel}.`;
        return interaction.reply({ content: msg });
      } catch (err) {
        console.error('Error en /slowmode:', err);
        return interaction.reply({ content: '❌ No pude cambiar el modo lento del canal.', ephemeral: true });
      }
    }

    // Comando /slowmode-remove
    if (interaction.commandName === 'slowmode-remove') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasPermission) {
        return interaction.reply({ content: '❌ No tienes permisos para quitar el modo lento.', ephemeral: true });
      }

      try {
        await interaction.channel.setRateLimitPerUser(0, `Slowmode eliminado por ${interaction.user.tag}`);
        return interaction.reply({ content: `✅ Modo lento eliminado en ${interaction.channel}.` });
      } catch (err) {
        console.error('Error en /slowmode-remove:', err);
        return interaction.reply({ content: '❌ No pude quitar el modo lento del canal.', ephemeral: true });
      }
    }

    // Comando /purge
    if (interaction.commandName === 'purge') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasPermission) {
        return interaction.reply({ content: '❌ No tienes permisos para borrar mensajes.', ephemeral: true });
      }

      const cantidad = interaction.options.getInteger('cantidad');
      const filtroUsuario = interaction.options.getUser('usuario');

      await interaction.deferReply({ ephemeral: true });
      try {
        const fetched = await interaction.channel.messages.fetch({ limit: 100 });
        const candidates = fetched.filter(m => {
          if (m.pinned) return false;
          if (filtroUsuario && m.author.id !== filtroUsuario.id) return false;
          return true;
        });

        const toDelete = Array.from(candidates.values()).slice(0, cantidad);
        if (toDelete.length === 0) {
          return interaction.editReply('ℹ️ No se encontraron mensajes borrables (los fijados se omiten).');
        }

        const deleted = await interaction.channel.bulkDelete(toDelete, true);
        return interaction.editReply(`🗑️ Se han eliminado **${deleted.size}** mensajes.`);
      } catch (err) {
        console.error('Error en /purge:', err);
        return interaction.editReply('❌ No pude borrar los mensajes (los de más de 14 días no se pueden borrar en lote).');
      }
    }

    // Comando /ticket_transcript
    if (interaction.commandName === 'ticket_transcript') {
      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(MEDIA_MANAGER_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({ content: '❌ Solo el staff puede generar transcripciones.', ephemeral: true });
      }

      if (!interaction.channel.name.includes('ticket')) {
        return interaction.reply({ content: '❌ Este comando solo se puede usar dentro de un canal de ticket.', ephemeral: true });
      }

      await interaction.deferReply({ ephemeral: true });
      try {
        const messages = await interaction.channel.messages.fetch({ limit: 100 });
        const sorted = Array.from(messages.values()).reverse();
        let content = `=== TRANSCRIPCIÓN PARCIAL: #${interaction.channel.name} ===\nSolicitada por: ${interaction.user.tag}\n\n`;
        for (const m of sorted) {
          content += `[${new Date(m.createdTimestamp).toLocaleString()}] ${m.author.tag}: ${m.content || '[adjunto/embed]'}\n`;
        }

        const attachment = new AttachmentBuilder(Buffer.from(content, 'utf-8'), {
          name: `transcript-${interaction.channel.name}.txt`
        });

        const transcriptChannel = interaction.guild.channels.cache.get(TRANSCRIPT_CHANNEL_ID)
          || await interaction.guild.channels.fetch(TRANSCRIPT_CHANNEL_ID).catch(() => null);

        if (transcriptChannel && transcriptChannel.isTextBased()) {
          const logEmbed = new EmbedBuilder()
            .setTitle('📄 Transcripción de Ticket (Abierto)')
            .setColor(0x5865F2)
            .addFields(
              { name: '📌 Canal', value: `${interaction.channel}`, inline: true },
              { name: '👤 Solicitado por', value: `${interaction.user}`, inline: true },
              { name: '💬 Mensajes', value: `${sorted.length}`, inline: true }
            )
            .setTimestamp();
          await transcriptChannel.send({ embeds: [logEmbed], files: [attachment] });
        }

        return interaction.editReply({
          content: `✅ Transcripción enviada a <#${TRANSCRIPT_CHANNEL_ID}> sin cerrar el ticket.`,
          files: [new AttachmentBuilder(Buffer.from(content, 'utf-8'), { name: `transcript-${interaction.channel.name}.txt` })]
        });
      } catch (err) {
        console.error('Error en /ticket_transcript:', err);
        return interaction.editReply('❌ No pude generar la transcripción del ticket.');
      }
    }

    // Comando /ss-info
    if (interaction.commandName === 'ss-info') {
      const ssEmbed = new EmbedBuilder()
        .setTitle('🛡️ Protocolo y Reglas de ScreenShare — TheronMC')
        .setDescription(
          'Sigue estas indicaciones para que la revisión sea rápida y sin incidencias:\n\n' +
          '• **No cierres** programas, carpetas ni el launcher durante la SS.\n' +
          '• **No borres** archivos ni vacíes la papelera mientras te revisan.\n' +
          '• Ten preparado **AnyDesk** o la herramienta que te indique el SS Team.\n' +
          '• Mantén el respeto en llamada y responde a las instrucciones del staff.'
        )
        .setColor(0x3498DB)
        .setFooter({ text: 'TheronMC Network • SS Team' })
        .setTimestamp();

      return interaction.reply({ embeds: [ssEmbed] });
    }

    // Comando /ticket_priority
    if (interaction.commandName === 'ticket_priority') {
      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(MEDIA_MANAGER_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({ content: '❌ Solo el staff puede cambiar la prioridad de un ticket.', ephemeral: true });
      }

      if (!interaction.channel.name.includes('ticket')) {
        return interaction.reply({ content: '❌ Este comando solo se puede usar dentro de un canal de ticket.', ephemeral: true });
      }

      const nivel = interaction.options.getString('nivel');
      const priorityMap = {
        baja: { label: '🟢 Baja', color: 0x57F287, prefix: 'baja' },
        media: { label: '🟡 Media', color: 0xFEE75C, prefix: 'media' },
        alta: { label: '🟠 Alta', color: 0xFFA500, prefix: 'alta' },
        urgente: { label: '🔴 Urgente', color: 0xED4245, prefix: 'urgente' }
      };
      const cfg = priorityMap[nivel];

      const cleanBaseName = interaction.channel.name.replace(/^(baja|media|alta|urgente)-/, '');
      const newChannelName = `${cfg.prefix}-${cleanBaseName}`.slice(0, 100);
      await interaction.channel.setName(newChannelName).catch(() => {});

      const priorityEmbed = new EmbedBuilder()
        .setTitle('📌 Prioridad del Ticket Actualizada')
        .setDescription(`La prioridad de este ticket ha sido establecida en **${cfg.label}** por ${interaction.user}.`)
        .setColor(cfg.color)
        .setTimestamp();

      return interaction.reply({ embeds: [priorityEmbed] });
    }

    // Comando /lock
    if (interaction.commandName === 'lock') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasPermission) {
        return interaction.reply({ content: '❌ No tienes permisos para bloquear canales.', ephemeral: true });
      }

      const razon = interaction.options.getString('razon')?.trim() || 'Sin motivo especificado';
      try {
        await interaction.channel.permissionOverwrites.edit(interaction.guild.id, {
          SendMessages: false
        });

        const lockEmbed = new EmbedBuilder()
          .setTitle('🔒 Canal Bloqueado')
          .setDescription(`Este canal ha sido bloqueado por ${interaction.user}.\n**Motivo:** ${razon}`)
          .setColor(0xED4245)
          .setTimestamp();

        return interaction.reply({ embeds: [lockEmbed] });
      } catch (err) {
        console.error('Error en /lock:', err);
        return interaction.reply({ content: '❌ No pude bloquear el canal. Revisa los permisos del bot.', ephemeral: true });
      }
    }

    // Comando /unlock
    if (interaction.commandName === 'unlock') {
      const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasPermission) {
        return interaction.reply({ content: '❌ No tienes permisos para desbloquear canales.', ephemeral: true });
      }

      try {
        await interaction.channel.permissionOverwrites.edit(interaction.guild.id, {
          SendMessages: null
        });

        const unlockEmbed = new EmbedBuilder()
          .setTitle('🔓 Canal Desbloqueado')
          .setDescription(`Este canal ha sido desbloqueado por ${interaction.user}. Ya se puede volver a escribir.`)
          .setColor(0x57F287)
          .setTimestamp();

        return interaction.reply({ embeds: [unlockEmbed] });
      } catch (err) {
        console.error('Error en /unlock:', err);
        return interaction.reply({ content: '❌ No pude desbloquear el canal. Revisa los permisos del bot.', ephemeral: true });
      }
    }

    // Comando /afk
    if (interaction.commandName === 'afk') {
      const razon = interaction.options.getString('razon')?.trim() || 'Ausente';
      afkUsers.set(interaction.user.id, {
        reason: razon.slice(0, 200),
        since: Date.now()
      });

      const afkEmbed = new EmbedBuilder()
        .setDescription(`💤 ${interaction.user} ahora está **AFK**.\n**Motivo:** ${razon.slice(0, 200)}`)
        .setColor(0x5865F2)
        .setTimestamp();

      return interaction.reply({ embeds: [afkEmbed] });
    }

    // Comando /ticket_move
    if (interaction.commandName === 'ticket_move') {
      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID) || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({ content: '❌ Solo el staff puede mover de categoría los tickets.', ephemeral: true });
      }

      if (!interaction.channel.name.includes('ticket')) {
        return interaction.reply({ content: '❌ Este comando solo se puede usar dentro de un canal de ticket.', ephemeral: true });
      }

      const targetCategoryId = interaction.options.getString('categoria');
      try {
        await interaction.channel.setParent(targetCategoryId);

        let newRoleId = STAFF_ROLE_ID;
        if (targetCategoryId === CATEGORY_MEDIA) {
          newRoleId = MEDIA_MANAGER_ROLE_ID;
        }

        const overwrites = interaction.channel.permissionOverwrites.cache;
        for (const [id, overwrite] of overwrites) {
          if (overwrite.type === 0 && id !== interaction.guild.id) {
            await interaction.channel.permissionOverwrites.delete(id).catch(() => {});
          }
        }

        await interaction.channel.permissionOverwrites.create(newRoleId, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true
        });

        await interaction.reply({ content: `✅ El ticket ha sido movido de categoría correctamente.` });
      } catch (error) {
        console.error('Error al mover el ticket:', error);
        await interaction.reply({ content: '❌ Hubo un error al intentar mover el ticket de categoría.', ephemeral: true });
      }
    }

    if (interaction.commandName === 'ticket_rename') {
      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID) || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({ content: '❌ Solo el staff puede renombrar los tickets.', ephemeral: true });
      }

      if (!interaction.channel.name.includes('ticket')) {
        return interaction.reply({ content: '❌ Este comando solo se puede usar dentro de un canal de ticket.', ephemeral: true });
      }

      const nuevoNombre = interaction.options.getString('nombre').toLowerCase().replace(/\s+/g, '-');

      try {
        const nombreAnterior = interaction.channel.name;
        await interaction.channel.setName(nuevoNombre);

        const renameEmbed = new EmbedBuilder()
          .setDescription(`✏️ Este ticket ha sido renombrado de \`${nombreAnterior}\` a **${nuevoNombre}** por ${interaction.user}`)
          .setColor(0xFEE75C);

        await interaction.reply({ embeds: [renameEmbed] });
      } catch (error) {
        console.error('Error al renombrar el canal:', error);
        await interaction.reply({ content: '❌ Hubo un error al intentar renombrar el canal.', ephemeral: true });
      }
    }

    if (interaction.commandName === 'ticket_add') {
      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID) || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({ content: '❌ Solo el staff puede añadir usuarios a los tickets.', ephemeral: true });
      }

      if (!interaction.channel.name.includes('ticket')) {
        return interaction.reply({ content: '❌ Este comando solo se puede usar dentro de un canal de ticket.', ephemeral: true });
      }

      const userToAdd = interaction.options.getUser('usuario');

      try {
        await interaction.channel.permissionOverwrites.create(userToAdd, {
          ViewChannel: true,
          SendMessages: true,
          AttachFiles: true,
          ReadMessageHistory: true
        });

        await interaction.reply({
          content: `${interaction.user} ha añadido a ${userToAdd} al ticket`
        });
      } catch (error) {
        console.error('Error al añadir usuario al ticket:', error);
        await interaction.reply({ content: '❌ Hubo un error al intentar añadir al usuario al ticket.', ephemeral: true });
      }
    }
  }

  if (interaction.isStringSelectMenu()) {
    if (interaction.customId === 'ticket_select') {
      const option = interaction.values[0];
      const user = interaction.user;
      const guild = interaction.guild;

      const existingChannel = guild.channels.cache.find(c => c.name === `ticket-${user.username.toLowerCase()}`);
      if (existingChannel) {
        return interaction.reply({
          content: `❌ Ya tienes un ticket abierto en ${existingChannel}.`,
          ephemeral: true
        });
      }

      if (option === 'soporte') {
        const modal = new ModalBuilder().setCustomId('modal_soporte').setTitle('Soporte');
        const inputNick = new TextInputBuilder().setCustomId('input_nick').setLabel('¿Cual es tu nick?').setStyle(TextInputStyle.Short).setRequired(true);
        const inputDuda = new TextInputBuilder().setCustomId('input_duda').setLabel('¿Cual es tu duda?').setStyle(TextInputStyle.Paragraph).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(inputNick), new ActionRowBuilder().addComponents(inputDuda));
        return await interaction.showModal(modal);
      }

      if (option === 'bugs') {
        const modal = new ModalBuilder().setCustomId('modal_bugs').setTitle('Bugs');
        const nick = new TextInputBuilder().setCustomId('nick').setLabel('¿Cuál es tu nick?').setStyle(TextInputStyle.Short).setRequired(true);
        const modalidad = new TextInputBuilder().setCustomId('modalidad').setLabel('¿En qué modalidad ha sido el bug?').setStyle(TextInputStyle.Short).setRequired(true);
        const como = new TextInputBuilder().setCustomId('como').setLabel('¿Cómo se hace ese bug?').setStyle(TextInputStyle.Paragraph).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(nick), new ActionRowBuilder().addComponents(modalidad), new ActionRowBuilder().addComponents(como));
        return await interaction.showModal(modal);
      }

      if (option === 'reportes') {
        const modal = new ModalBuilder().setCustomId('modal_reportes').setTitle('Reportes');
        const nick = new TextInputBuilder().setCustomId('nick').setLabel('¿Cuál es tu nick?').setStyle(TextInputStyle.Short).setRequired(true);
        const aQuien = new TextInputBuilder().setCustomId('aquien').setLabel('¿A quién quieres reportar?').setStyle(TextInputStyle.Short).setRequired(true);
        const explica = new TextInputBuilder().setCustomId('explica').setLabel('Explica por qué quieres reportar').setStyle(TextInputStyle.Paragraph).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(nick), new ActionRowBuilder().addComponents(aQuien), new ActionRowBuilder().addComponents(explica));
        return await interaction.showModal(modal);
      }

      if (option === 'revives') {
        const modal = new ModalBuilder().setCustomId('modal_revives').setTitle('Revives');
        const nick = new TextInputBuilder().setCustomId('nick').setLabel('¿Cuál es tu nick?').setStyle(TextInputStyle.Short).setRequired(true);
        const detalle = new TextInputBuilder().setCustomId('detalle').setLabel('Detalle').setStyle(TextInputStyle.Paragraph).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(nick), new ActionRowBuilder().addComponents(detalle));
        return await interaction.showModal(modal);
      }

      if (option === 'apelacion') {
        const modal = new ModalBuilder().setCustomId('modal_apelacion').setTitle('Apelación');
        const nick = new TextInputBuilder().setCustomId('nick').setLabel('¿Cuál es tu nick?').setStyle(TextInputStyle.Short).setRequired(true);
        const porque = new TextInputBuilder().setCustomId('porque').setLabel('¿Por qué quieres apelar?').setStyle(TextInputStyle.Paragraph).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(nick), new ActionRowBuilder().addComponents(porque));
        return await interaction.showModal(modal);
      }

      if (option === 'media') {
        const modal = new ModalBuilder().setCustomId('modal_media').setTitle('Media');
        const nick = new TextInputBuilder().setCustomId('nick').setLabel('¿Cuál es tu nick?').setStyle(TextInputStyle.Short).setRequired(true);
        const requisitos = new TextInputBuilder().setCustomId('requisitos').setLabel('¿Cumples con los requisitos?').setStyle(TextInputStyle.Short).setRequired(true);
        const enlace = new TextInputBuilder().setCustomId('enlace').setLabel('Enlace').setStyle(TextInputStyle.Short).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(nick), new ActionRowBuilder().addComponents(requisitos), new ActionRowBuilder().addComponents(enlace));
        return await interaction.showModal(modal);
      }

      if (option === 'postulacion') {
        const modal = new ModalBuilder().setCustomId('modal_postulacion').setTitle('Postulación');
        const nick = new TextInputBuilder().setCustomId('nick').setLabel('¿Cuál es tu nick?').setStyle(TextInputStyle.Short).setRequired(true);
        const portafolio = new TextInputBuilder().setCustomId('portafolio').setLabel('¿Tienes portafolio?').setStyle(TextInputStyle.Short).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(nick), new ActionRowBuilder().addComponents(portafolio));
        return await interaction.showModal(modal);
      }
    }
  }

  if (interaction.isModalSubmit()) {
    if (interaction.customId.startsWith('modal_ban_appeal:')) {
      const targetUserId = interaction.customId.split(':')[1];
      const appealReason = interaction.fields.getTextInputValue('appeal_reason').trim();
      const record = banAppealRecords.get(targetUserId);

      const appealEmbed = new EmbedBuilder()
        .setTitle('⚖️ Nueva Apelación de Baneo')
        .setColor(0xFEE75C)
        .setDescription(
          `Una persona ha apelado su baneo${record?.guildName ? ` en **${record.guildName}**` : ''}.\n\n` +
          `**Motivo de la apelación:**\n> ${appealReason}`
        )
        .addFields(
          { name: '👤 Usuario que apeló', value: `${interaction.user.tag} (\`${interaction.user.id}\`)`, inline: true },
          { name: '📄 Motivo del baneo', value: record?.reason ? `\`${record.reason}\`` : 'No registrado', inline: false }
        )
        .setTimestamp();

      const dmResult = await safeSendDM(APPEAL_REVIEWER_ID, {
        content: `📢 Una persona (**${interaction.user.tag}**) ha apelado su baneo.`,
        embeds: [appealEmbed]
      }, interaction.guild);

      if (!dmResult.ok) {
        return interaction.reply({
          content: '❌ No se pudo enviar tu apelación por mensaje privado. Revisa que el destinatario permita MDs o que el bot comparta servidor con él.',
          ephemeral: true
        });
      }

      return interaction.reply({
        content: '✅ Tu apelación ha sido enviada correctamente.',
        ephemeral: true
      });
    }

    if (interaction.customId.startsWith('modal_sug_manage:')) {
      const targetMessageId = interaction.customId.split(':')[1];
      const hasRole = interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para responder sugerencias.',
          ephemeral: true
        });
      }

      const rawState = interaction.fields.getTextInputValue('sug_state').trim().toLowerCase();
      const staffNote = interaction.fields.getTextInputValue('sug_note').trim() || 'Sin comentario adicional.';

      let statusLabel = '⏳ En revisión';
      let color = 0xFEE75C;
      let closeButtons = false;

      if (rawState === 'aceptada' || rawState === 'aceptar' || rawState === 'si') {
        statusLabel = '✅ Aceptada';
        color = 0x57F287;
        closeButtons = true;
      } else if (rawState === 'rechazada' || rawState === 'rechazar' || rawState === 'no') {
        statusLabel = '❌ Rechazada';
        color = 0xED4245;
        closeButtons = true;
      }

      const targetChannel = interaction.guild.channels.cache.get(SUGGESTIONS_CHANNEL_ID)
        || await interaction.guild.channels.fetch(SUGGESTIONS_CHANNEL_ID).catch(() => null);
      const targetMsg = targetChannel
        ? await targetChannel.messages.fetch(targetMessageId).catch(() => null)
        : null;

      if (!targetMsg || !targetMsg.embeds[0]) {
        return interaction.reply({
          content: '❌ No se encontró el mensaje de la sugerencia.',
          ephemeral: true
        });
      }

      const votes = suggestionVotes.get(targetMessageId) || { upvotes: new Set(), downvotes: new Set() };
      const oldEmbed = targetMsg.embeds[0];
      const rawDesc = (oldEmbed.description || '').replace(/^>\s*/, '');

      const updatedEmbed = EmbedBuilder.from(oldEmbed)
        .setColor(color)
        .setFields(
          { name: '👍 A favor', value: `**${votes.upvotes.size}**`, inline: true },
          { name: '👎 En contra', value: `**${votes.downvotes.size}**`, inline: true },
          { name: '📌 Estado', value: `**${statusLabel}**`, inline: true },
          { name: `🛡️ Respuesta de ${interaction.user.tag}`, value: staffNote, inline: false }
        );

      if (rawDesc) {
        updatedEmbed.setDescription(`> ${rawDesc}`);
      }

      const updatedRow = buildSuggestionButtons(votes.upvotes.size, votes.downvotes.size, closeButtons);
      await targetMsg.edit({ embeds: [updatedEmbed], components: [updatedRow] }).catch(() => {});

      return interaction.reply({
        content: `✅ Sugerencia actualizada como **${statusLabel}**.`,
        ephemeral: true
      });
    }

    if (interaction.customId.startsWith('modal_app_reject:')) {
      const appId = interaction.customId.split(':')[1];
      const appRecord = completedApplications.get(appId);
      const cfg = getApplicationTypeConfig(appRecord?.appType || 'staff');
      const hasRole = interaction.member.roles.cache.has(cfg.reviewerRoleId)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para rechazar postulaciones.',
          ephemeral: true
        });
      }

      const reason = interaction.fields.getTextInputValue('reject_reason').trim();
      if (!reason) {
        return interaction.reply({
          content: '❌ Debes escribir un motivo para rechazar la postulación.',
          ephemeral: true
        });
      }

      const applicant = appRecord
        ? await client.users.fetch(appRecord.userId).catch(() => null)
        : null;

      if (appRecord) {
        completedApplications.delete(appId);
      }

      const baseEmbed = interaction.message?.embeds?.[0]
        ? EmbedBuilder.from(interaction.message.embeds[0])
        : new EmbedBuilder();

      const updatedEmbed = baseEmbed
        .setColor(0xED4245)
        .addFields({ name: '❌ Motivo del rechazo', value: reason, inline: false })
        .setFooter({ text: `Rechazada por ${interaction.user.tag}` });

      const disabledRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`app_reject:${appId}`)
          .setLabel(`Rechazada por ${interaction.user.username}`)
          .setStyle(ButtonStyle.Danger)
          .setDisabled(true)
      );

      if (interaction.message) {
        await interaction.message.edit({
          embeds: [updatedEmbed],
          components: [disabledRow]
        }).catch(() => {});
      }

      if (applicant) {
        await safeSendDM(applicant, {
          content: `❌ Lamentablemente tu postulación de **${cfg.label}** en **${interaction.guild.name}** ha sido **RECHAZADA** por **${interaction.user.tag}**.\n- **Motivo:** ${reason}`
        }, interaction.guild);
      }

      return interaction.reply({
        content: `❌ Postulación (${cfg.label}) marcada como **RECHAZADA** por ${interaction.user}.\n- **Motivo:** ${reason}`
      });
    }

    if (interaction.customId.startsWith('modal_app_accept:')) {
      const appId = interaction.customId.split(':')[1];
      const appRecord = completedApplications.get(appId);
      const cfg = getApplicationTypeConfig(appRecord?.appType || 'staff');
      const hasRole = interaction.member.roles.cache.has(cfg.reviewerRoleId)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para aceptar postulaciones.',
          ephemeral: true
        });
      }

      const reason = interaction.fields.getTextInputValue('accept_reason')?.trim() || 'Postulación aprobada por el equipo.';

      const applicant = appRecord
        ? await client.users.fetch(appRecord.userId).catch(() => null)
        : null;

      if (appRecord) {
        completedApplications.delete(appId);
      }

      const baseEmbed = interaction.message?.embeds?.[0]
        ? EmbedBuilder.from(interaction.message.embeds[0])
        : new EmbedBuilder();

      const updatedEmbed = baseEmbed
        .setColor(0x57F287)
        .addFields({ name: '✅ Motivo de aceptación', value: reason, inline: false })
        .setFooter({ text: `Aceptada por ${interaction.user.tag}` });

      const disabledRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`app_accept:${appId}`)
          .setLabel(`Aceptada por ${interaction.user.username}`)
          .setStyle(ButtonStyle.Success)
          .setDisabled(true)
      );

      if (interaction.message) {
        await interaction.message.edit({
          embeds: [updatedEmbed],
          components: [disabledRow]
        }).catch(() => {});
      }

      if (applicant) {
        await safeSendDM(applicant, {
          content: `🎉 ¡Felicidades! Tu postulación de **${cfg.label}** en **${interaction.guild.name}** ha sido **ACEPTADA** por **${interaction.user.tag}**.\n- **Motivo:** ${reason}`
        }, interaction.guild);
      }

      return interaction.reply({
        content: `✅ Postulación (${cfg.label}) marcada como **ACEPTADA** por ${interaction.user}.\n- **Motivo:** ${reason}`
      });
    }

    const guild = interaction.guild;
    const user = interaction.user;
    let embedFields = [];
    let modalTitle = 'Ticket';
    let targetCategoryId = CATEGORY_SOPORTE;

    if (interaction.customId === 'modal_soporte') {
      modalTitle = 'Soporte';
      targetCategoryId = CATEGORY_SOPORTE;
      embedFields = [
        { name: '¿Cuál es tu Nick de minecraft?', value: `\`${interaction.fields.getTextInputValue('input_nick')}\``, inline: false },
        { name: '¿Cuál es tu problema o duda?', value: `\`${interaction.fields.getTextInputValue('input_duda')}\``, inline: false }
      ];
    } else if (interaction.customId === 'modal_bugs') {
      modalTitle = 'Bugs';
      targetCategoryId = CATEGORY_SOPORTE;
      embedFields = [
        { name: '¿Cuál es tu nick?', value: `\`${interaction.fields.getTextInputValue('nick')}\``, inline: false },
        { name: '¿En qué modalidad ha sido el bug?', value: `\`${interaction.fields.getTextInputValue('modalidad')}\``, inline: false },
        { name: '¿Cómo se hace ese bug?', value: `\`${interaction.fields.getTextInputValue('como')}\``, inline: false }
      ];
    } else if (interaction.customId === 'modal_reportes') {
      modalTitle = 'Reportes';
      targetCategoryId = CATEGORY_REPORTES;
      embedFields = [
        { name: '¿Cuál es tu nick?', value: `\`${interaction.fields.getTextInputValue('nick')}\``, inline: false },
        { name: '¿A quién quieres reportar?', value: `\`${interaction.fields.getTextInputValue('aquien')}\``, inline: false },
        { name: 'Explica por qué quieres reportar', value: `\`${interaction.fields.getTextInputValue('explica')}\``, inline: false }
      ];
    } else if (interaction.customId === 'modal_revives') {
      modalTitle = 'Revives';
      targetCategoryId = CATEGORY_REVIVE;
      embedFields = [
        { name: '¿Cuál es tu nick?', value: `\`${interaction.fields.getTextInputValue('nick')}\``, inline: false },
        { name: 'Detalle', value: `\`${interaction.fields.getTextInputValue('detalle')}\``, inline: false }
      ];
    } else if (interaction.customId === 'modal_apelacion') {
      modalTitle = 'Apelación';
      targetCategoryId = CATEGORY_APELACIONES;
      embedFields = [
        { name: '¿Cuál es tu nick?', value: `\`${interaction.fields.getTextInputValue('nick')}\``, inline: false },
        { name: '¿Por qué quieres apelar?', value: `\`${interaction.fields.getTextInputValue('porque')}\``, inline: false }
      ];
    } else if (interaction.customId === 'modal_media') {
      modalTitle = 'Media';
      targetCategoryId = CATEGORY_MEDIA;
      embedFields = [
        { name: '¿Cuál es tu nick?', value: `\`${interaction.fields.getTextInputValue('nick')}\``, inline: false },
        { name: '¿Cumples con los requisitos?', value: `\`${interaction.fields.getTextInputValue('requisitos')}\``, inline: false },
        { name: 'Enlace', value: `\`${interaction.fields.getTextInputValue('enlace')}\``, inline: false }
      ];
    } else if (interaction.customId === 'modal_postulacion') {
      modalTitle = 'Postulación';
      targetCategoryId = CATEGORY_TICKET_POSTULACIONES;
      embedFields = [
        { name: '¿Cuál es tu nick?', value: `\`${interaction.fields.getTextInputValue('nick')}\``, inline: false },
        { name: '¿Tienes portafolio?', value: `\`${interaction.fields.getTextInputValue('portafolio')}\``, inline: false }
      ];
    }

    if (embedFields.length > 0) {
      await interaction.deferReply({ ephemeral: true });

      const assignedRoleId = (targetCategoryId === CATEGORY_MEDIA) ? MEDIA_MANAGER_ROLE_ID : STAFF_ROLE_ID;

      const ticketChannel = await guild.channels.create({
        name: `ticket-${user.username}`,
        type: ChannelType.GuildText,
        parent: targetCategoryId,
        permissionOverwrites: [
          { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles] },
          { id: assignedRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
        ],
      });

      startOrResetTicketInactivity(guild.id, ticketChannel.id, user.id);

      const ticketEmbed = new EmbedBuilder()
        .setTitle(`TheronMc | Network — ${modalTitle}`)
        .setDescription(`Ticket creado por <@${user.id}>. Gracias por contactar con nosotros. 💯`)
        .addFields(embedFields)
        .setColor(0x0099FF)
        .setTimestamp();

      const claimButton = new ButtonBuilder()
        .setCustomId('claim_ticket')
        .setLabel('Reclamar Ticket')
        .setStyle(ButtonStyle.Success)
        .setEmoji('🙋‍♂️');

      const closeButton = new ButtonBuilder()
        .setCustomId('close_ticket')
        .setLabel('Cerrar Ticket')
        .setStyle(ButtonStyle.Danger)
        .setEmoji('🔒');

      const buttonRow = new ActionRowBuilder().addComponents(claimButton, closeButton);

      await ticketChannel.send({
        content: `${user} <@&${assignedRoleId}>`,
        embeds: [ticketEmbed],
        components: [buttonRow]
      });

      await interaction.editReply({
        content: `✅ Tu ticket ha sido creado correctamente en ${ticketChannel}`
      });
    }
  }

  if (interaction.isButton()) {
    // Participar / quitar participación en sorteo
    if (interaction.customId.startsWith('giveaway_enter:')) {
      const giveawayId = interaction.customId.split(':')[1];
      const giveaway = giveawaysMap.get(giveawayId);

      if (!giveaway || giveaway.ended || Date.now() >= giveaway.endsAt) {
        return interaction.reply({
          content: '❌ Este sorteo ya ha finalizado.',
          ephemeral: true
        });
      }

      if (!Array.isArray(giveaway.participants)) {
        giveaway.participants = [];
      }

      const idx = giveaway.participants.indexOf(interaction.user.id);
      if (idx !== -1) {
        giveaway.participants.splice(idx, 1);
        saveGiveawaysToDisk();
        await interaction.message.edit({
          embeds: [buildGiveawayEmbed(giveaway)],
          components: [buildGiveawayButtons(giveaway)]
        }).catch(() => {});
        return interaction.reply({
          content: `🗑️ Has salido del sorteo de **${giveaway.prize}**.`,
          ephemeral: true
        });
      } else {
        giveaway.participants.push(interaction.user.id);
        saveGiveawaysToDisk();
        await interaction.message.edit({
          embeds: [buildGiveawayEmbed(giveaway)],
          components: [buildGiveawayButtons(giveaway)]
        }).catch(() => {});
        return interaction.reply({
          content: `🎉 ¡Estás participando en el sorteo de **${giveaway.prize}**!`,
          ephemeral: true
        });
      }
    }

    // Votar en encuesta (/encuesta-crear)
    if (interaction.customId.startsWith('poll_vote:')) {
      const [, pollMessageId, optionIdxStr] = interaction.customId.split(':');
      const optionIdx = parseInt(optionIdxStr, 10);
      const pollData = activePolls.get(pollMessageId);

      if (!pollData || Date.now() >= pollData.endsAt) {
        return interaction.reply({
          content: '❌ Esta encuesta ya ha finalizado.',
          ephemeral: true
        });
      }

      if (isNaN(optionIdx) || optionIdx < 0 || optionIdx >= pollData.options.length) {
        return interaction.reply({
          content: '❌ Opción no válida.',
          ephemeral: true
        });
      }

      const previousVote = pollData.votes.get(interaction.user.id);
      if (previousVote === optionIdx) {
        pollData.votes.delete(interaction.user.id);
        await interaction.reply({
          content: `🗑️ Has quitado tu voto de la opción **${optionIdx + 1}. ${pollData.options[optionIdx]}**.`,
          ephemeral: true
        });
      } else {
        pollData.votes.set(interaction.user.id, optionIdx);
        await interaction.reply({
          content: `🗳️ Has votado por **${optionIdx + 1}. ${pollData.options[optionIdx]}**.`,
          ephemeral: true
        });
      }

      const updatedEmbed = buildPollEmbed(pollData, false);
      const updatedComponents = buildPollComponents(pollMessageId, pollData.options.length, false);
      await interaction.message.edit({ embeds: [updatedEmbed], components: updatedComponents }).catch(() => {});
      return;
    }

    // Botón Apelar en el DM de baneo automático
    if (interaction.customId.startsWith('open_ban_appeal:')) {
      const targetUserId = interaction.customId.split(':')[1];

      if (interaction.user.id !== targetUserId) {
        return interaction.reply({
          content: '❌ Este botón solo pertenece al usuario baneado.',
          ephemeral: true
        });
      }

      const modal = new ModalBuilder()
        .setCustomId(`modal_ban_appeal:${targetUserId}`)
        .setTitle('Apelar baneo');

      const appealReasonInput = new TextInputBuilder()
        .setCustomId('appeal_reason')
        .setLabel('¿Cuál es el motivo de tu apelación?')
        .setPlaceholder('Explica por qué apelas el baneo...')
        .setStyle(TextInputStyle.Paragraph)
        .setMinLength(5)
        .setMaxLength(1000)
        .setRequired(true);

      modal.addComponents(new ActionRowBuilder().addComponents(appealReasonInput));
      return await interaction.showModal(modal);
    }

    // Botón de verificación
    if (interaction.customId === 'verify_user_role') {
      await interaction.deferReply({ ephemeral: true });

      const member = interaction.member || await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
      if (!member) {
        return interaction.editReply({ content: '❌ No se pudo encontrar tu perfil en el servidor.' });
      }

      if (member.roles.cache.has(VERIFY_ROLE_ID)) {
        return interaction.editReply({
          content: `ℹ️ Ya tienes el rol <@&${VERIFY_ROLE_ID}> asignado.`
        });
      }

      try {
        await member.roles.add(VERIFY_ROLE_ID, 'Verificación mediante botón /panel-verificacion');

        const verifyLogChannel = interaction.guild.channels.cache.get(VERIFY_LOGS_CHANNEL_ID)
          || await interaction.guild.channels.fetch(VERIFY_LOGS_CHANNEL_ID).catch(() => null);

        if (verifyLogChannel && verifyLogChannel.isTextBased()) {
          const createdUnix = Math.floor(interaction.user.createdTimestamp / 1000);
          const joinedUnix = member.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;

          const infoEmbed = new EmbedBuilder()
            .setTitle('✅ Usuario Verificado')
            .setThumbnail(interaction.user.displayAvatarURL({ dynamic: true, size: 512 }))
            .setColor(0x57F287)
            .addFields(
              { name: '👤 Usuario', value: `${interaction.user} (\`${interaction.user.tag}\`)`, inline: true },
              { name: '🆔 ID de Usuario', value: `\`${interaction.user.id}\``, inline: true },
              { name: '🏷️ Rol Asignado', value: `<@&${VERIFY_ROLE_ID}>`, inline: true },
              { name: '📅 Cuenta Creada', value: `<t:${createdUnix}:F>\n(<t:${createdUnix}:R>)`, inline: true },
              {
                name: '📥 Entró al Servidor',
                value: joinedUnix ? `<t:${joinedUnix}:F>\n(<t:${joinedUnix}:R>)` : 'Desconocido',
                inline: true
              },
              {
                name: '🤖 Es Bot',
                value: interaction.user.bot ? 'Sí' : 'No',
                inline: true
              },
              {
                name: '📛 Apodo en el Servidor',
                value: member.nickname ? `\`${member.nickname}\`` : '*Ninguno*',
                inline: true
              }
            )
            .setFooter({ text: `Servidor: ${interaction.guild.name} • ID: ${interaction.guild.id}` })
            .setTimestamp();

          await verifyLogChannel.send({ embeds: [infoEmbed] }).catch(() => {});
        }

        return interaction.editReply({
          content: `✅ ¡Te has verificado correctamente! Se te ha asignado el rol <@&${VERIFY_ROLE_ID}>.`
        });
      } catch (error) {
        console.error('Error al asignar rol de verificación:', error);
        return interaction.editReply({
          content: '❌ No pude asignarte el rol de verificación. Revisa que el rol del bot esté por encima del rol a asignar y tenga permiso **Gestionar roles**.'
        });
      }
    }

    // Botones de sugerencias
    if (interaction.customId === 'sug_up' || interaction.customId === 'sug_down') {
      const msgId = interaction.message.id;
      const votes = suggestionVotes.get(msgId) || { upvotes: new Set(), downvotes: new Set() };
      const uid = interaction.user.id;

      if (interaction.customId === 'sug_up') {
        if (votes.upvotes.has(uid)) {
          votes.upvotes.delete(uid);
        } else {
          votes.upvotes.add(uid);
          votes.downvotes.delete(uid);
        }
      } else {
        if (votes.downvotes.has(uid)) {
          votes.downvotes.delete(uid);
        } else {
          votes.downvotes.add(uid);
          votes.upvotes.delete(uid);
        }
      }

      suggestionVotes.set(msgId, votes);

      const oldEmbed = interaction.message.embeds[0];
      const updatedFields = (oldEmbed.fields || []).map((f, idx) => {
        if (idx === 0) return { name: f.name, value: `**${votes.upvotes.size}**`, inline: true };
        if (idx === 1) return { name: f.name, value: `**${votes.downvotes.size}**`, inline: true };
        return f;
      });

      const updatedEmbed = EmbedBuilder.from(oldEmbed).setFields(updatedFields);
      const updatedRow = buildSuggestionButtons(votes.upvotes.size, votes.downvotes.size, false);

      return interaction.update({ embeds: [updatedEmbed], components: [updatedRow] });
    }

    if (interaction.customId === 'sug_manage') {
      const hasRole = interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);

      if (!hasRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para responder sugerencias.',
          ephemeral: true
        });
      }

      const modal = new ModalBuilder()
        .setCustomId(`modal_sug_manage:${interaction.message.id}`)
        .setTitle('Responder Sugerencia');

      const stateInput = new TextInputBuilder()
        .setCustomId('sug_state')
        .setLabel('Estado (aceptada / rechazada / revision)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const noteInput = new TextInputBuilder()
        .setCustomId('sug_note')
        .setLabel('Comentario del staff')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false);

      modal.addComponents(
        new ActionRowBuilder().addComponents(stateInput),
        new ActionRowBuilder().addComponents(noteInput)
      );

      return await interaction.showModal(modal);
    }

    if (
      interaction.customId === 'open_app_staff' ||
      interaction.customId === 'open_app_ssteam' ||
      interaction.customId === 'open_application_channel'
    ) {
      const appType = interaction.customId === 'open_app_ssteam' ? 'ssteam' : 'staff';
      const cfg = getApplicationTypeConfig(appType);
      const panelKey = `${interaction.guild.id}:${appType}`;
      const panelInfo = applicationPanels.get(panelKey);

      if (!panelInfo || panelInfo.isOpen === false) {
        return interaction.reply({
          content: `❌ Las postulaciones de **${cfg.label}** están cerradas.`,
          ephemeral: true
        });
      }

      if (activeApplications.has(interaction.user.id)) {
        const existingApp = activeApplications.get(interaction.user.id);
        return interaction.reply({
          content: `❌ Ya tienes una postulación en curso en <#${existingApp.channelId}>.`,
          ephemeral: true
        });
      }

      await interaction.deferReply({ ephemeral: true });

      try {
        const cleanUser = interaction.user.username.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 20) || 'usuario';
        const channelName = `${cfg.channelPrefix}-${cleanUser}`;

        const overwrites = [
          { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: interaction.user.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory]
          },
          {
            id: cfg.reviewerRoleId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
          }
        ];

        const appChannel = await interaction.guild.channels.create({
          name: channelName,
          type: ChannelType.GuildText,
          parent: CATEGORY_POSTULACIONES,
          permissionOverwrites: overwrites,
          reason: `Canal de postulación (${cfg.label}) de ${interaction.user.tag}`
        });

        activeApplications.set(interaction.user.id, {
          guildId: interaction.guild.id,
          channelId: appChannel.id,
          appType,
          step: 0,
          answers: []
        });

        channelApplicationData.set(appChannel.id, {
          userId: interaction.user.id,
          appType,
          answers: []
        });

        await appChannel.send({
          content: `👋 ¡Hola ${interaction.user}! Vamos a comenzar tu postulación de **${cfg.label}**. Responde a cada pregunta escribiendo en este canal (escribe \`cancelar\` para abortar).\n\n**Pregunta 1/${cfg.questions.length}:**\n${cfg.questions[0]}`
        });

        return interaction.editReply({
          content: `✅ He creado tu canal de postulación de **${cfg.label}** en ${appChannel}.`
        });
      } catch (error) {
        console.error('Error al crear canal de postulación:', error);
        return interaction.editReply({
          content: '❌ No pude crear el canal de postulación. Revisa los permisos del bot y el ID de categoría.'
        });
      }
    }

    if (interaction.customId.startsWith('app_reject:')) {
      const appId = interaction.customId.split(':')[1];
      const appRecord = completedApplications.get(appId);
      const cfg = getApplicationTypeConfig(appRecord?.appType || 'staff');
      const hasRole = interaction.member.roles.cache.has(cfg.reviewerRoleId)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para rechazar postulaciones.',
          ephemeral: true
        });
      }

      const modal = new ModalBuilder()
        .setCustomId(`modal_app_reject:${appId}`)
        .setTitle(`Rechazar Postulación (${cfg.label})`);

      const rejectReasonInput = new TextInputBuilder()
        .setCustomId('reject_reason')
        .setLabel('Motivo del rechazo')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);

      modal.addComponents(new ActionRowBuilder().addComponents(rejectReasonInput));
      return await interaction.showModal(modal);
    }

    if (interaction.customId.startsWith('app_accept:')) {
      const appId = interaction.customId.split(':')[1];
      const appRecord = completedApplications.get(appId);
      const cfg = getApplicationTypeConfig(appRecord?.appType || 'staff');
      const hasRole = interaction.member.roles.cache.has(cfg.reviewerRoleId)
        || interaction.member.roles.cache.has(REQUIRED_ROLE_ID)
        || interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!hasRole) {
        return interaction.reply({
          content: '❌ No tienes permisos para aceptar postulaciones.',
          ephemeral: true
        });
      }

      const reason = interaction.fields.getTextInputValue('accept_reason')?.trim() || 'Postulación aprobada por el equipo.';

      const applicant = appRecord
        ? await client.users.fetch(appRecord.userId).catch(() => null)
        : null;

      if (appRecord) {
        completedApplications.delete(appId);
      }

      const baseEmbed = interaction.message?.embeds?.[0]
        ? EmbedBuilder.from(interaction.message.embeds[0])
        : new EmbedBuilder();

      const updatedEmbed = baseEmbed
        .setColor(0x57F287)
        .addFields({ name: '✅ Motivo de aceptación', value: reason, inline: false })
        .setFooter({ text: `Aceptada por ${interaction.user.tag}` });

      const disabledRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`app_accept:${appId}`)
          .setLabel(`Aceptada por ${interaction.user.username}`)
          .setStyle(ButtonStyle.Success)
          .setDisabled(true)
      );

      if (interaction.message) {
        await interaction.message.edit({
          embeds: [updatedEmbed],
          components: [disabledRow]
        }).catch(() => {});
      }

      if (applicant) {
        await safeSendDM(applicant, {
          content: `🎉 ¡Felicidades! Tu postulación de **${cfg.label}** en **${interaction.guild.name}** ha sido **ACEPTADA** por **${interaction.user.tag}**.\n- **Motivo:** ${reason}`
        }, interaction.guild);
      }

      return interaction.reply({
        content: `✅ Postulación (${cfg.label}) marcada como **ACEPTADA** por ${interaction.user}.\n- **Motivo:** ${reason}`
      });
    }

    if (interaction.customId === 'claim_ticket') {
      const isStaff = interaction.member.roles.cache.has(STAFF_ROLE_ID)
        || interaction.member.roles.cache.has(MEDIA_MANAGER_ROLE_ID)
        || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
      if (!isStaff) {
        return interaction.reply({ content: '❌ Solo el staff puede reclamar tickets.', ephemeral: true });
      }

      const ticketsData = loadJsonFile(STATS_FILE);
      const staffId = interaction.user.id;
      ticketsData.semanal[staffId] = (ticketsData.semanal[staffId] || 0) + 1;
      ticketsData.mensual[staffId] = (ticketsData.mensual[staffId] || 0) + 1;
      saveJsonFile(STATS_FILE, ticketsData);

      const claimEmbed = new EmbedBuilder()
        .setDescription(`🙋‍♂️ Este ticket ha sido reclamado por ${interaction.user}`)
        .setColor(0x57F287);

      const disabledClaimButton = new ButtonBuilder()
        .setCustomId('claim_ticket')
        .setLabel(`Reclamado por ${interaction.user.username}`)
        .setStyle(ButtonStyle.Success)
        .setEmoji('✅')
        .setDisabled(true);

      const closeButton = new ButtonBuilder()
        .setCustomId('close_ticket')
        .setLabel('Cerrar Ticket')
        .setStyle(ButtonStyle.Danger)
        .setEmoji('🔒');

      const row = new ActionRowBuilder().addComponents(disabledClaimButton, closeButton);

      await interaction.message.edit({ components: [row] }).catch(() => {});
      return interaction.reply({ embeds: [claimEmbed] });
    }

    if (interaction.customId === 'close_ticket') {
      const channel = interaction.channel;
      clearTicketInactivityTimers(channel.id);

      await interaction.reply({ content: '🔒 Cerrando ticket y guardando transcripción...' });

      try {
        const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
        const sortedMessages = messages ? Array.from(messages.values()).reverse() : [];

        let transcriptContent = `=== TRANSCRIPCIÓN DEL TICKET: ${channel.name} ===\n\n`;
        sortedMessages.forEach(m => {
          transcriptContent += `[${new Date(m.createdTimestamp).toLocaleString()}] ${m.author.tag}: ${m.content}\n`;
        });

        const attachment = new AttachmentBuilder(Buffer.from(transcriptContent, 'utf-8'), {
          name: `transcripcion-${channel.name}.txt`
        });

        const transcriptChannel = interaction.guild.channels.cache.get(TRANSCRIPT_CHANNEL_ID)
          || await interaction.guild.channels.fetch(TRANSCRIPT_CHANNEL_ID).catch(() => null);

        if (transcriptChannel && transcriptChannel.isTextBased()) {
          const logEmbed = new EmbedBuilder()
            .setTitle('📁 Ticket Cerrado')
            .setColor(0xED4245)
            .addFields(
              { name: '📌 Canal', value: channel.name, inline: true },
              { name: '🔒 Cerrado por', value: `${interaction.user.tag}`, inline: true },
              { name: '💬 Mensajes enviados', value: `${sortedMessages.length}`, inline: true }
            )
            .setTimestamp();

          await transcriptChannel.send({ embeds: [logEmbed], files: [attachment] }).catch(() => {});
        }
      } catch (err) {
        console.error('Error al generar transcripción al cerrar ticket:', err);
      }

      setTimeout(() => {
        channel.delete().catch(() => {});
      }, 2500);
    }
  }
});

client.login(TOKEN);