// Run Conquest (the /game app) Terms of Use and Privacy Policy.
// SEPARATE from the website's FahhKit terms (constants/terms.js, /terms/:type),
// which stay as they are. Rendered by components/game-legal/* both inside the
// app and on the public pages /privacy and /terms.
//
// The privacy text is written from an audit of what this client really does
// (see the "what we collect" list). If the app starts collecting something new
// - or adds an SDK - update the text AND ios/App/App/PrivacyInfo.xcprivacy,
// then bump EFFECTIVE_DATE in config/legal.js: that date is what
// the sign-up screen records as "accepted".
//
// Operator, contact email, country and effective date live in config/legal.js.

import { isNative } from '../utils/geo'
import {
  CONTACT_EMAIL,
  COUNTRY,
  EFFECTIVE_DATE,
  OPERATOR,
} from '../config/legal'

export const GAME_TERMS_VERSION = EFFECTIVE_DATE
export const GAME_OPERATOR = OPERATOR
export const GAME_CONTACT_EMAIL = CONTACT_EMAIL
// Minimum age to play. Enforced at sign-up (GameSignUpScreen).
export const GAME_MIN_AGE = 13

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
// '2026-12-17' -> '17 December 2026'. Anything unparsable
// is shown as-is.
export function formatLegalDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso))
  if (!m) return String(iso)
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}
export const GAME_LEGAL_LAST_UPDATED = formatLegalDate(EFFECTIVE_DATE)

const intro = (what) =>
  `${what} apply to Run Conquest, a running game made by ${GAME_OPERATOR}, ${COUNTRY} ("we", "us"). By creating an account or playing, you accept them.`

// Text that differs on the Android / iOS apps (no payment wording there; the
// web keeps it). webOnly(web, native): `native` omitted/null drops the item.
const webOnly = (web, native = null) => ({ __web: web, __native: native })

const WEB_LEGAL_DOCS = {
  terms: {
    title: 'Terms of Use',
    intro: intro('These terms'),
    sections: [
      {
        id: 'age',
        title: 'Who can play',
        paras: [
          `You must be at least ${GAME_MIN_AGE} years old to create an account or play. If you are under 18, a parent or guardian must agree to these terms for you. If we learn that someone under ${GAME_MIN_AGE} has an account, we will close it.`,
        ],
      },
      {
        id: 'account',
        title: 'Your account',
        paras: [
          'One account per person, with true details. Do not share your account or sell or transfer it. You are responsible for what happens on it, so tell us at once if you think someone else is using it.',
        ],
      },
      {
        id: 'content',
        title: 'What you post',
        paras: [
          'You may choose a nickname, upload a profile photo and write messages in your club chat. Other players can see them. You keep ownership of your content, and you give us permission to store and show it inside the game so the game can work.',
          'Your content must not:',
        ],
        list: [
          'be hateful, harassing, threatening, sexual or violent, or bully or target anyone;',
          'show or ask for personal information about another person, or impersonate a person, a club or us;',
          'be spam, advertising or a scam, or break the law or anyone’s rights;',
          'include photos that show nudity, other people without their consent, or anything unsafe.',
        ],
        after:
          'We may remove content, change a nickname or photo, or suspend or close your account without notice if you break these rules. You can report a player or a message and block a player from the game (tap the player’s profile, or tap their chat message). We review reports and act on them.',
      },
      {
        id: 'zero-tolerance',
        title: 'No abuse and no cheating',
        paras: [
          'We do not tolerate abuse, harassment or hate towards other players. We also do not tolerate cheating, including GPS spoofing or fake-location apps, emulators, vehicles, bots, scripts, exploiting bugs, or running several accounts to gain an advantage.',
          'We may remove runs, reset territory, coins or scores, suspend or permanently ban accounts that do this. Our checks for cheating are automatic and may be reviewed by us.',
        ],
      },
      {
        id: 'virtual',
        title: 'Fahhcoin, items and territory',
        paras: [
          'Fahhcoin, heroes, cosmetics and other in-game items are virtual. They have no cash value, cannot be exchanged for money or transferred between accounts, and are only licensed to you to use in the game. You do not own them.',
          'Territory is a feature of the game only. Capturing or holding a parcel on the map gives you no legal right, title or claim over any real land or place, and it is not a real-world boundary.',
          webOnly(
            'Fahhcoin can be earned by playing or added with a redeem code. Where a purchase is offered, you pay in NPR through Khalti and the price is shown before you pay. Purchases are final except where the law or Khalti requires a refund.',
            'Fahhcoin can be earned by playing or added with a redeem code.'
          ),
        ],
      },
      {
        id: 'safety',
        title: 'Run safely',
        paras: [
          'Run Conquest asks you to move outdoors. Run at your own risk and use common sense:',
        ],
        list: [
          'obey traffic rules, and never run on a road open to traffic when it is not safe;',
          'do not trespass: stay off private property and areas you are not allowed to enter, just to capture territory;',
          'watch your surroundings and do not look at the screen while crossing a road or on uneven ground;',
          'stop if you feel unwell. The game gives general fitness-style numbers (distance, pace, steps) and is not medical advice. Talk to a doctor before starting any exercise if you have a health concern.',
        ],
        after:
          'Routes the app suggests are only suggestions. As far as the law allows, we are not responsible for injury, loss or damage that happens while you play.',
      },
      {
        id: 'location',
        title: 'Location',
        paras: [
          'The game needs your location to work. While the app is open it uses your location to show you on the map. During a run it keeps tracking your route even with the screen locked. You can turn location off in your phone settings or end the run at any time, but the game cannot track a run without it.',
        ],
      },
      {
        id: 'termination',
        title: 'Ending your account',
        paras: [
          webOnly(
            'You can stop playing at any time and delete your account yourself in the app: Settings → Account → Delete account. We may suspend or end an account that breaks these terms. If we end your account for breaking these terms you are not entitled to a refund of any virtual items.',
            'You can stop playing at any time and delete your account yourself in the app: Settings → Account → Delete account. We may suspend or end an account that breaks these terms. If we end your account for breaking these terms you are not entitled to any compensation for virtual items.'
          ),
        ],
      },
      {
        id: 'liability',
        title: 'Our responsibility',
        paras: [
          'The game is provided “as is”, without any promise that it will be available all the time or free of errors. As far as the law allows, we are not liable for any indirect or consequential loss, and our total liability to you for anything related to the game is limited to the amount you paid us for it. Nothing here limits a right you have by law that cannot be limited.',
        ],
      },
      {
        id: 'apple',
        title: 'Apple and Google',
        paras: [
          'These terms are between you and us only. Apple Inc. and Google LLC (and their app stores) are not a party to them, are not responsible for the game or its content, and have no duty to provide maintenance or support for it. If the game does not meet a warranty that applies to it, you can tell Apple or Google and they may refund the purchase price of the app (if any); beyond that, they have no warranty duty for it. We, not Apple or Google, handle any claim about the game, including product liability, legal compliance and intellectual property. Apple and its subsidiaries are third-party beneficiaries of these terms as they apply to the iOS app and may enforce them against you. Apple’s standard end-user licence agreement applies to the iOS app as well, only where these terms are silent.',
        ],
      },
      {
        id: 'changes',
        title: 'Changes, law and contact',
        paras: [
          `We may change the game or these terms. If a change matters, we will tell you in the app or by email, and the “Last updated” date above changes. Using the game after that means you accept the new terms. These terms follow the laws of ${COUNTRY}. Questions: ${GAME_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },

  privacy: {
    title: 'Privacy Policy',
    intro: intro('This policy'),
    sections: [
      {
        id: 'collect',
        title: 'What we collect and why',
        paras: ['When you use Run Conquest we handle this information:'],
        list: [
          'Account details: your full name, email address, mobile number, country and date of birth, which you give at sign-up. This is to create and secure your account and to check your age.',
          'Sign in with Google or Apple: we receive the identity token and the name and email address they share. Apple may give a private relay address instead of your real one. We never see your Google or Apple password.',
          'Profile: your nickname, an optional profile photo, and the hero and cosmetics you choose. These are shown to other players.',
          'Location: your GPS position, which is needed for the map, your runs and your territory. See “Your location” below.',
          'Run data: for each run the route (a list of GPS points with time, accuracy, altitude and speed), distance, duration, pace, step count and the territory and rewards it earned. This is to record your run, work out territory and scores, and spot cheating.',
          'Motion data: the phone’s step counter and compass, to count steps and show the direction you face. Step counts are saved with your run.',
          'Club and chat: your club membership and the messages you write in your club chat. Everyone in your club can see them.',
          webOnly(
            'Purchases and rewards: your Fahhcoin balance, items, redeem codes you use, and a record of each purchase (amount and status). Payment itself happens on Khalti; we never receive your card or wallet details.',
            'Rewards: your Fahhcoin balance, items and the redeem codes you use.'
          ),
          'Push notification token: a code from Apple (APNs) or Google (FCM) for your device so we can send the notifications you allow. You can turn categories off in Settings → Notifications.',
          'Technical data: like any online service, our server receives your IP address and technical details such as the app version with each request.',
        ],
        after:
          'The app also keeps a short diagnostic log on your phone to help fix crashes. It stays on your phone; it is not sent to us unless you share it with us yourself.',
      },
      {
        id: 'location',
        title: 'Your location',
        paras: [
          'We use precise location in two ways. While the app is open, your position shows you on the map and is sent to our server to find the territory around you and to tell whether the game is available in your area. We do not track you when the app is closed.',
          'When you start a run, the game keeps tracking your route in the background so it still works with the screen locked or the app in another window (on Android a “Run in progress” notification is shown while this happens; on iOS the status bar turns blue). Background tracking starts only when a run starts and stops when you finish or stop the run. Location is never collected in the background otherwise.',
          'You can deny or withdraw location permission in your phone settings at any time. Without it you can still look around the game but cannot track a run.',
        ],
      },
      {
        id: 'share',
        title: 'Who we share it with',
        paras: [
          'We do not sell your personal data, and we do not use it for advertising. The app has no ads, no advertising ID, no analytics or ad-tracking SDKs and does not track you across other companies’ apps or sites.',
          'We share data only to run the game:',
        ],
        list: [
          'Other players: your nickname, profile photo, level, club, territory and leaderboard standing, and your chat messages to your club. Your phone number and date of birth are not shown on your public profile.',
          'Google (Firebase Cloud Messaging) and Apple (APNs) deliver push notifications. Google and Apple also handle sign-in if you choose “Continue with Google / Apple”.',
          webOnly('Khalti processes payments where a purchase is offered.'),
          'Map and route providers: OpenFreeMap / OpenStreetMap supply the map tiles and walking routes, and Open-Meteo supplies the weather shown on the map. They receive the map area, route end points or an approximate location that your phone asks for, along with your IP address.',
          'Our hosting providers, who store and serve the game’s data for us.',
          'Authorities, when the law requires it, or to protect players and the game.',
        ],
      },
      {
        id: 'keep',
        title: 'How long we keep it',
        paras: [
          webOnly(
            'We keep your data while your account is active. When you delete your account we delete or anonymise your personal data, except records we must keep by law (such as payment records) or that we need for security and to prevent abuse, which we keep only as long as needed.',
            'We keep your data while your account is active. When you delete your account we delete or anonymise your personal data, except records we must keep by law or that we need for security and to prevent abuse, which we keep only as long as needed.'
          ),
        ],
      },
      {
        id: 'delete',
        title: 'Delete your account',
        paras: [
          webOnly(
            'You can delete your account yourself in the app: open Settings → Account → Delete account and confirm. This removes your profile, runs, territory, club membership, Fahhcoin, items and purchases in the game, and cannot be undone. If you signed in with Apple you can also remove the app from your Apple ID settings.',
            'You can delete your account yourself in the app: open Settings → Account → Delete account and confirm. This removes your profile, runs, territory, club membership, Fahhcoin, items in the game, and cannot be undone. If you signed in with Apple you can also remove the app from your Apple ID settings.'
          ),
          `If you cannot open the app, email ${GAME_CONTACT_EMAIL} from your account email and we will delete it for you.`,
        ],
      },
      {
        id: 'rights',
        title: 'Your rights',
        paras: [
          `You can ask to see, correct, export or delete the data we hold about you, to object to how we use it, or to withdraw a permission, by emailing ${GAME_CONTACT_EMAIL}. You can edit your profile and nickname in the app. You can also report a player or a message, and block a player, from their profile or chat message. We answer within a reasonable time. You may also complain to the data protection authority where you live.`,
        ],
      },
      {
        id: 'children',
        title: 'Children',
        paras: [
          `Run Conquest is for people aged ${GAME_MIN_AGE} and over. We do not knowingly collect data from anyone younger. If you think a child under ${GAME_MIN_AGE} has an account, email ${GAME_CONTACT_EMAIL} and we will delete it.`,
        ],
      },
      {
        id: 'security',
        title: 'Security',
        paras: [
          'Data is sent to our servers over encrypted connections. No system is perfectly secure, so please use a password you do not use elsewhere.',
        ],
      },
      {
        id: 'changes',
        title: 'Changes and contact',
        paras: [
          `We may update this policy. If a change matters, we will tell you in the app or by email, and the “Last updated” date above changes. Contact: ${GAME_OPERATOR}, ${COUNTRY}, ${GAME_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
  // Public page /delete-account (web only): where the store listings point for
  // "how do I delete my account".
  delete: {
    title: 'Delete your account',
    intro: `How to delete your Run Conquest account, made by ${OPERATOR}, ${COUNTRY}. Deleting is permanent and cannot be undone.`,
    sections: [
      {
        id: 'in-app',
        title: 'Delete it in the app',
        paras: ['The quickest way is inside the Run Conquest app:'],
        list: [
          'Open Run Conquest and sign in.',
          'Open Settings, then Account.',
          'Tap Delete account and confirm.',
        ],
        after:
          'Your account is deleted straight away and you are signed out. If you signed in with Apple, you can also remove the app from your Apple ID settings.',
      },
      {
        id: 'what',
        title: 'What is deleted',
        paras: ['Deleting your account permanently removes:'],
        list: [
          'your profile, name and nickname;',
          'your runs, stats, XP and level;',
          'your territories and club membership;',
          'your Fahhcoin, heroes and items in the game.',
        ],
        after:
          'Runs saved on your phone that have not uploaded yet will not count. We may keep records we must keep by law, or that we need for security and to prevent abuse, only as long as needed. See the Privacy Policy for details.',
      },
      {
        id: 'by-email',
        title: 'Cannot open the app? Ask by email',
        paras: [
          `If you cannot sign in or open the app, email ${CONTACT_EMAIL} from the email address on your account. Include your nickname and, if you can, your phone number or user id. We will confirm it is your account and delete it for you.`,
        ],
      },
    ],
  },
}

// Resolve webOnly() items for a platform: native text never mentions payments.
export function buildLegalDocs(native) {
  const pick = (x) =>
    x && typeof x === 'object' && '__web' in x
      ? native
        ? x.__native
        : x.__web
      : x
  const walk = (v) =>
    Array.isArray(v)
      ? v
          .map(pick)
          .filter((i) => i != null)
          .map(walk)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, i]) => [k, walk(i)]))
        : v
  return walk(WEB_LEGAL_DOCS)
}

export const GAME_LEGAL_DOCS = buildLegalDocs(isNative)
