/**
 * Découpage d'un message Discord trop long pour le chat Minecraft
 *
 * Une ligne de chat est limitée à 256 caractères, commande (`/gc `, `/oc `)
 * comprise. Au-delà, le message est envoyé en autant de lignes que nécessaire,
 * chacune avec son en-tête (« D > Pseudo: »), dans la limite de `maxLines` : si
 * elle est atteinte, la dernière ligne finit par « ... » et `truncated` vaut true.
 *
 * L'espacement entre les lignes est assuré par ChatQueue (minIntervalMs).
 *
 * @author Fabien83560
 * @version 1.0.0
 * @license ISC
 */

const { sanitizeForMinecraft } = require("./sanitizeForMinecraft.js");

// 256, moins « /gc » et son espace (4), moins le suffixe anti-doublon que
// ChatQueue peut ajouter (une espace et trois caractères au plus).
const MAX_LINE_LENGTH = 256 - 4 - 4;

const ELLIPSIS = '...';

/**
 * Couper un texte sans séparer les deux moitiés d'un emoji (paire UTF-16).
 *
 * @param {string} text - Texte à couper
 * @param {number} max - Longueur maximale
 * @returns {string} Début du texte
 */
function hardCut(text, max) {
    const code = text.charCodeAt(max - 1);
    const splitsPair = code >= 0xD800 && code <= 0xDBFF;
    return text.substring(0, splitsPair ? max - 1 : max);
}

/**
 * Trouver le début du texte tenant dans `max` caractères, coupé entre deux mots.
 *
 * @param {string} text - Texte plus long que `max`
 * @param {number} max - Longueur maximale
 * @param {number} nextMax - Place disponible sur la ligne suivante (0 si aucune)
 * @returns {string} Début du texte
 */
function cutAtWord(text, max, nextMax) {
    // Une espace en position `max` (juste après la limite) est une coupure valable
    const space = text.lastIndexOf(' ', max);

    // Une espace trop en arrière gâcherait la ligne (mot ou lien interminable) :
    // on ne l'accepte que si la suite tient en entier sur la ligne suivante.
    if (space > max / 2 || (space > 0 && text.length - space - 1 <= nextMax)) {
        return text.substring(0, space);
    }

    return hardCut(text, max);
}

/**
 * Répartir un message sur une ou plusieurs lignes de chat Minecraft.
 *
 * @param {string} head - En-tête de la première ligne (« D > Pseudo répond à X: »)
 * @param {string} nextHead - En-tête des lignes suivantes (« D > Pseudo: »)
 * @param {string} content - Texte du message
 * @param {object} [options]
 * @param {number} [options.maxLines=Infinity] - Nombre maximal de lignes
 * @param {number} [options.maxLength] - Longueur maximale d'une ligne, en-tête compris
 * @returns {{lines: string[], truncated: boolean}} Lignes prêtes à envoyer, dans
 *          l'ordre (au moins une), et si la fin du message a été retirée
 */
function splitForMinecraft(head, nextHead, content, { maxLines = Infinity, maxLength = MAX_LINE_LENGTH } = {}) {
    // Même nettoyage que ChatQueue, fait avant de mesurer les longueurs
    head = sanitizeForMinecraft(head);
    nextHead = sanitizeForMinecraft(nextHead);
    let rest = sanitizeForMinecraft(content).trim();

    const nextRoom = maxLength - nextHead.length - 1;
    const lines = [];
    let lineHead = head;
    let room = maxLength - head.length - 1;

    while (rest.length > room) {
        if (lines.length + 1 >= maxLines) {
            lines.push(`${lineHead} ${cutAtWord(rest, room - ELLIPSIS.length, 0).trimEnd()}${ELLIPSIS}`);
            return { lines, truncated: true };
        }

        const part = cutAtWord(rest, room, nextRoom);
        lines.push(`${lineHead} ${part.trimEnd()}`);
        rest = rest.substring(part.length).trimStart();
        lineHead = nextHead;
        room = nextRoom;
    }

    lines.push(`${lineHead} ${rest}`);
    return { lines, truncated: false };
}

module.exports = { splitForMinecraft, MAX_LINE_LENGTH };
