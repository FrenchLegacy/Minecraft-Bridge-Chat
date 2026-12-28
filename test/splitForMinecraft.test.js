'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { splitForMinecraft, MAX_LINE_LENGTH } = require('../src/shared/splitForMinecraft');
const BridgeCoordinator = require('../src/discord/bridge/BridgeCoordinator');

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

test('message très long : deux lignes au plus, la seconde finit par ...', () => {
    const lines = splitForMinecraft(HEAD, NEXT, words(600));
    assert.equal(lines.length, 2);
    assert.ok(lines.every(l => l.length <= MAX_LINE_LENGTH));
    assert.match(lines[1], /mot\d+\.\.\.$/);
});

test('lien long : gardé entier sur la seconde ligne', () => {
    const url = `https://exemple.fr/${'x'.repeat(200)}`;
    assert.deepEqual(splitForMinecraft(HEAD, NEXT, `regarde ${url}`), [`${HEAD} regarde`, `${NEXT} ${url}`]);
});

test('emojis sans espace : aucun emoji coupé en deux', () => {
    for (const pad of ['', 'a']) {
        for (const line of splitForMinecraft(HEAD, NEXT, pad + '😀'.repeat(400))) {
            assert.ok(line.isWellFormed());
            assert.ok(line.length <= MAX_LINE_LENGTH);
        }
    }
});

test('coordinateur : les deux lignes partent dans l\'ordre, sans rien entre elles', async () => {
    const sent = [];
    const coordinator = Object.create(BridgeCoordinator.prototype);
    coordinator.minecraftManager = {
        sendMessage: async (id, message) => { sent.push(message); }
    };
    const data = who => ({ author: { username: who }, content: words(60) });
    await Promise.all(['Alice', 'Bob'].map(who => coordinator.sendLinesToMinecraft(
        'g1', coordinator.formatDiscordMessageForMinecraft(data(who), 'guild'), 'guild'
    )));
    assert.deepEqual(sent.map(m => m.split(':')[0]), ['D > Alice', 'D > Alice', 'D > Bob', 'D > Bob']);
});

test('coordinateur : une ligne perdue est signalée comme un échec', async () => {
    const coordinator = Object.create(BridgeCoordinator.prototype);
    let n = 0;
    coordinator.sendMessageToMinecraft = async () => { if (++n === 2) throw new Error('perdu'); };
    await assert.rejects(coordinator.sendLinesToMinecraft('g1', ['a', 'b'], 'guild'), /perdu/);
});
