'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { splitForMinecraft: split, MAX_LINE_LENGTH } = require('../src/shared/splitForMinecraft');
const staffDirectory = require('../src/shared/StaffDirectory');
const BridgeCoordinator = require('../src/discord/bridge/BridgeCoordinator');

const splitForMinecraft = (...args) => split(...args).lines;
const HEAD = 'D > Fabien répond à Bob:';
const NEXT = 'D > Fabien:';
const words = n => Array.from({ length: n }, (_, i) => `mot${i}`).join(' ');
const body = (line, head) => line.substring(head.length + 1);

test('message court : une seule ligne', () => {
    assert.deepEqual(splitForMinecraft(HEAD, NEXT, 'salut'), [`${HEAD} salut`]);
});

test('pile à la limite : une ligne ; un caractère de plus : deux', () => {
    const room = MAX_LINE_LENGTH - HEAD.length - 1;
    assert.equal(splitForMinecraft(HEAD, NEXT, 'a'.repeat(room)).length, 1);
    assert.equal(splitForMinecraft(HEAD, NEXT, 'a'.repeat(room + 1)).length, 2);
});

test('message long : deux lignes, coupées entre deux mots, sans perte', () => {
    const text = words(60);
    const lines = splitForMinecraft(HEAD, NEXT, text);
    assert.equal(lines.length, 2);
    assert.ok(lines.every(l => l.length <= MAX_LINE_LENGTH));
    assert.equal(`${body(lines[0], HEAD)} ${body(lines[1], NEXT)}`, text);
});

test('message Discord de taille maximale : autant de lignes que nécessaire, sans perte', () => {
    for (const size of [2000, 4000]) {
        const text = words(1000).substring(0, size).trim();
        const lines = splitForMinecraft(HEAD, NEXT, text);
        assert.ok(lines.length <= Math.ceil(size / 220));
        assert.ok(lines.every(l => l.length <= MAX_LINE_LENGTH));
        assert.ok(lines.slice(1).every(l => l.startsWith(`${NEXT} `)));
        assert.equal(lines.map((l, i) => body(l, i ? NEXT : HEAD)).join(' '), text);
    }
});

test('lien long : gardé entier sur la seconde ligne', () => {
    const url = `https://exemple.fr/${'x'.repeat(200)}`;
    assert.deepEqual(splitForMinecraft(HEAD, NEXT, `regarde ${url}`), [`${HEAD} regarde`, `${NEXT} ${url}`]);
});

test('emojis sans espace : aucun emoji coupé en deux', () => {
    for (const pad of ['', 'a']) {
        const text = pad + '😀'.repeat(400);
        const lines = splitForMinecraft(HEAD, NEXT, text);
        assert.ok(lines.every(l => l.isWellFormed() && l.length <= MAX_LINE_LENGTH));
        assert.equal(lines.map((l, i) => body(l, i ? NEXT : HEAD)).join(''), text);
    }
});

test('limite de lignes : fin coupée par ... et signalée', () => {
    const cut = split(HEAD, NEXT, words(100), { maxLines: 1 });
    assert.equal(cut.lines.length, 1);
    assert.equal(cut.truncated, true);
    assert.ok(cut.lines[0].length <= MAX_LINE_LENGTH);
    assert.match(cut.lines[0], /mot\d+\.\.\.$/);
    assert.equal(split(HEAD, NEXT, 'salut', { maxLines: 1 }).truncated, false);
});

/** Fait passer un message par handleDiscordMessage, sans Discord ni Minecraft. */
async function bridge({ staff, content, failOnLine = 0 }) {
    const out = { sent: [], notices: [], reactions: [] };
    const coordinator = Object.create(BridgeCoordinator.prototype);
    coordinator.routingConfig = { discordToMinecraft: true };
    coordinator.discordManager = {
        getClient: () => ({ guilds: { fetch: async () => ({ members: { fetch: async () => ({ displayName: '[300] Alice' }) } }) } })
    };
    coordinator.minecraftManager = {
        _isStarted: true,
        getConnectedGuilds: () => [{ guildId: 'g1', guildName: 'G1' }],
        sendMessage: async (id, message) => {
            out.sent.push(message);
            if (out.sent.length === failOnLine) throw new Error('perdu');
        }
    };
    const original = staffDirectory.isStaffMember;
    staffDirectory.isStaffMember = () => staff;
    try {
        await coordinator.handleDiscordMessage({
            channelType: 'chat',
            content,
            author: { id: '1', username: 'alice', displayName: 'Alice' },
            messageRef: {
                guildId: 'd1',
                toJSON: () => null,
                reply: async payload => { out.notices.push(payload.content); return { delete: async () => {} }; },
                react: async emoji => { out.reactions.push(emoji); }
            }
        });
    } finally {
        staffDirectory.isStaffMember = original;
    }
    return out;
}

test('membre, message long : une ligne et un avertissement', async () => {
    const out = await bridge({ staff: false, content: words(100) });
    assert.equal(out.sent.length, 1);
    assert.equal(out.notices.length, 1);
    assert.match(out.notices[0], /trop long/);
});

test('membre, message court : aucun avertissement', async () => {
    const out = await bridge({ staff: false, content: 'salut' });
    assert.deepEqual(out.sent, ['D > Alice: salut']);
    assert.deepEqual(out.notices, []);
});

test('staff, message long : tout est envoyé, dans l\'ordre, sans avertissement', async () => {
    const text = words(300);
    const out = await bridge({ staff: true, content: text });
    assert.ok(out.sent.length > 5);
    assert.equal(out.sent.map(l => l.substring('D > [STAFF] Alice: '.length)).join(' '), text);
    assert.deepEqual(out.notices, []);
});

test('staff, une ligne perdue : réaction et avertissement', async () => {
    const out = await bridge({ staff: true, content: words(100), failOnLine: 2 });
    assert.deepEqual(out.reactions, ['❌']);
    assert.equal(out.notices.length, 1);
    assert.match(out.notices[0], /pas été envoyé en entier/);
});

test('deux messages longs du staff : leurs lignes ne se mélangent pas', async () => {
    const sent = [];
    const coordinator = Object.create(BridgeCoordinator.prototype);
    coordinator.minecraftManager = { sendMessage: async (id, message) => { sent.push(message); } };
    const lines = who => coordinator.formatDiscordMessageForMinecraft(
        { author: { username: who, staff: true }, content: words(60) }, 'guild').lines;
    await Promise.all(['Alice', 'Bob'].map(who => coordinator.sendLinesToMinecraft('g1', lines(who), 'guild')));
    assert.deepEqual(sent.map(m => m.split(':')[0].split(' ').pop()), ['Alice', 'Alice', 'Bob', 'Bob']);
});
