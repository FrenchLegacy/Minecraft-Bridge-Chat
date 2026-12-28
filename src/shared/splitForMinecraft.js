/**
 * Découpage d'un message Discord trop long pour le chat Minecraft
 *
 * Une ligne de chat est limitée à 256 caractères, commande (`/gc `, `/oc `)
 * comprise. Au-delà, le message est envoyé en deux lignes qui portent chacune
 * leur en-tête (« D > Pseudo: »). Jamais plus de deux : la fin d'un message
 * encore plus long est remplacée par « ... » pour ne pas inonder la guilde.
 *
 * L'espacement entre les deux lignes est assuré par ChatQueue (minIntervalMs).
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
 * Répartir un message sur une ou deux lignes de chat Minecraft.
 *
 * @param {string} head - En-tête de la première ligne (« D > Pseudo répond à X: »)
 * @param {string} nextHead - En-tête de la seconde ligne (« D > Pseudo: »)
 * @param {string} content - Texte du message
 * @param {number} [maxLength] - Longueur maximale d'une ligne, en-tête compris
 * @returns {string[]} Une ou deux lignes prêtes à envoyer
 */
function splitForMinecraft(head, nextHead, content, maxLength = MAX_LINE_LENGTH) {
    // Même nettoyage que ChatQueue, fait avant de mesurer les longueurs
    head = sanitizeForMinecraft(head);
    nextHead = sanitizeForMinecraft(nextHead);
    const text = sanitizeForMinecraft(content).trim();

    const firstRoom = maxLength - head.length - 1;
    const nextRoom = maxLength - nextHead.length - 1;

    if (text.length <= firstRoom) {
        return [`${head} ${text}`];
    }

    const first = cutAtWord(text, firstRoom, nextRoom);
    let rest = text.substring(first.length).trim();

    if (rest.length > nextRoom) {
        rest = cutAtWord(rest, nextRoom - ELLIPSIS.length, 0) + ELLIPSIS;
    }

    return [`${head} ${first.trimEnd()}`, `${nextHead} ${rest}`];
}

module.exports = { splitForMinecraft, MAX_LINE_LENGTH };
