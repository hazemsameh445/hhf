require('dotenv').config();
const {
    Client,
    GatewayIntentBits,
    Partials,
    ChannelType,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
    EmbedBuilder
} = require('discord.js');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ],
    partials: [Partials.Channel, Partials.Message, Partials.Channel]
});

const activeThreads = new Map();
const pendingUsers = new Set();

function botEmbed(text) {
    return new EmbedBuilder()
        .setAuthor({
            name: client.user.username,
            iconURL: client.user.displayAvatarURL()
        })
        .setDescription(text)
        .setColor(0x2ecc71);
}

client.once('ready', () => {
    console.log(`Logged in as ${client.user.tag}`);
});

// ================= USER DM =================
client.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    const userId = message.author.id;

    // ================ DM FROM USER =================
    if (message.channel.type === ChannelType.DM) {

        if (!activeThreads.has(userId) && !pendingUsers.has(userId)) {
            pendingUsers.add(userId);

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('open_ticket')
                    .setLabel('Yes, Open Ticket')
                    .setStyle(ButtonStyle.Success),
                new ButtonBuilder()
                    .setCustomId('no_ticket')
                    .setLabel('No')
                    .setStyle(ButtonStyle.Secondary)
            );

            await message.author.send({
                embeds: [botEmbed('Do you want to open a support ticket?')],
                components: [row]
            });
            return;
        }

        if (activeThreads.has(userId)) {
            const thread = activeThreads.get(userId);

            const embed = new EmbedBuilder()
                .setAuthor({
                    name: message.author.username,
                    iconURL: message.author.displayAvatarURL({ dynamic: true })
                })
                .setDescription(message.content || ' ')
                .setColor(0x2ecc71);

            // إرسال النص والملفات للثريد
            await thread.send({
                embeds: [embed],
                files: message.attachments.map(att => att.url)
            });
            await message.react('✅').catch(() => {});
        }
    }

    // ================ STAFF REPLY IN THREAD =================
    if (message.channel.isThread()) {
        const member = await message.guild.members.fetch(message.author.id);

        if (member.roles.cache.has(process.env.STAFF_ROLE_ID)) {
            const entry = [...activeThreads.entries()]
                .find(([_, t]) => t.id === message.channel.id);

            if (entry) {
                const user = await client.users.fetch(entry[0]);

                const embed = new EmbedBuilder()
                    .setAuthor({
                        name: member.user.username,
                        iconURL: member.user.displayAvatarURL({ dynamic: true })
                    })
                    .setDescription(message.content || ' ')
                    .setColor(0x2ecc71);

                await user.send({
                    embeds: [embed],
                    files: message.attachments.map(att => att.url)
                });
            }
        }
    }
});

// ================= INTERACTIONS =================
client.on('interactionCreate', async (interaction) => {

    if (interaction.isButton()) {
        try {
            if (!interaction.replied && !interaction.deferred) {
                await interaction.update({ components: [] }).catch(() => {});
            }
        } catch (e) { console.log(e); }

        if (interaction.customId === 'open_ticket') {
            const select = new StringSelectMenuBuilder()
                .setCustomId('choose_category')
                .setPlaceholder('Choose Category')
                .addOptions([
                    { label: 'Main Help', value: 'Main Help' },
                    { label: 'Social and Partner', value: 'Social and Partner' },
                    { label: 'Report', value: 'Report' }
                ]);

            const row = new ActionRowBuilder().addComponents(select);

            await interaction.user.send({
                embeds: [botEmbed('Choose Category')],
                components: [row]
            });
        }

        if (interaction.customId === 'no_ticket') {
            pendingUsers.delete(interaction.user.id);
            await interaction.user.send({
                embeds: [botEmbed('No problem! Contact us anytime ✈️')]
            });
        }

        if (interaction.customId === 'close_ticket') {
            const member = await interaction.guild.members.fetch(interaction.user.id);

            if (!member.roles.cache.has(process.env.STAFF_ROLE_ID)) {
                return interaction.reply({ content: 'Not allowed', ephemeral: true });
            }

            const entry = [...activeThreads.entries()]
                .find(([_, t]) => t.id === interaction.channel.id);

            if (entry) {
                const user = await client.users.fetch(entry[0]);

                if (!interaction.replied && !interaction.deferred) {
                    await interaction.reply({
                        embeds: [botEmbed('سيتم إغلاق التذكره')],
                        ephemeral: true
                    });
                }

                await user.send({
                    embeds: [botEmbed('Your ticket has been closed.\nWe hope we helped you.')]
                });

                activeThreads.delete(entry[0]);

                setTimeout(() => {
                    interaction.channel.delete().catch(() => {});
                }, 2000);
            }
        }
    }

    if (interaction.isStringSelectMenu()) {
        const category = interaction.values[0];
        const user = interaction.user;

        try {
            if (!interaction.replied && !interaction.deferred) {
                await interaction.update({ components: [] }).catch(() => {});
            }
        } catch (e) { console.log(e); }

        const guild = client.guilds.cache.get(process.env.GUILD_ID);
        const supportChannel = guild.channels.cache.get(process.env.SUPPORT_CHANNEL_ID);

        const thread = await supportChannel.threads.create({
            name: `Support - ${user.tag}`,
            autoArchiveDuration: 1440,
            type: ChannelType.PrivateThread
        });

        activeThreads.set(user.id, thread);
        pendingUsers.delete(user.id);

        const closeRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('close_ticket')
                .setLabel('Close Ticket')
                .setStyle(ButtonStyle.Danger)
        );

        await thread.send({
            content: `<@&${process.env.STAFF_ROLE_ID}>`,
            embeds: [botEmbed(
                `🛫 **New Support Ticket**
**User:** ${user.tag}
**User ID:** ${user.id}
**Category:** ${category}`
            )],
            components: [closeRow]
        });

        await user.send({
            embeds: [botEmbed('Your ticket has been created.\nPlease write your issue now.')]
        });
    }
});

client.login(process.env.TOKEN);
