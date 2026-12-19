import type { LegalDoc } from "./types";

const privacy: LegalDoc = {
  title: "Privacy Policy",
  intro:
    "This Privacy Policy explains what personal data KHELO24 collects, why we collect it, who we share it with, and the choices and rights you have under India's Digital Personal Data Protection Act, 2023.",
  sections: [
    {
      id: "who",
      title: "1. Who we are",
      body: [
        "KHELO24 is operated by **{{COMPANY}}** ({{CIN}}), {{ADDRESS}}. For the purposes of the Digital Personal Data Protection Act, 2023 (\"DPDP Act\") and its rules, we are the **Data Fiduciary** for the personal data described in this policy.",
        "This policy applies to the KHELO24 website and app, KHELO24 Original games, Sun wallet, Game Key redemption and payments. It does not apply to third-party games or websites, which have their own policies.",
      ],
    },
    {
      id: "collect",
      title: "2. Data we collect",
      body: [
        "We collect only what we need to run the Platform:",
        {
          ul: [
            "**Account data:** a user ID (UID), a random device or guest ID created by your browser, your nickname and avatar, and the login method you used.",
            "**Contact data:** your mobile number or email address, if you sign up with one, and the one-time passwords (OTPs) we send to verify it.",
            "**Wallet and game data:** your Sun balance and transaction history, Game Keys you redeem, items you use (such as revives or level skips), prediction game entries and results, game progress, scores, play time, favourites and recently played games.",
            "**Payment data:** order ID, amount, currency, payment method, status and the reference returned by the payment provider. For cryptocurrency payments, the wallet address and transaction hash. We do **not** receive or store your full card number, CVV, card PIN or UPI PIN.",
            "**Technical data:** IP address, browser and device type, operating system, language setting, approximate location derived from your IP (country or region), and logs of requests made to our servers.",
            "**Communications:** messages you send us, for example support, refund or grievance requests.",
          ],
        },
        "We do not ask for sensitive information such as government ID numbers, health data or precise GPS location.",
      ],
    },
    {
      id: "use",
      title: "3. How we use your data",
      body: [
        {
          ul: [
            "to create and secure your account and keep you logged in;",
            "to keep an accurate Sun wallet, redeem Game Keys and deliver purchases;",
            "to run games, including working out prediction game results on our servers;",
            "to process payments and refunds and keep the records required by tax and accounting laws;",
            "to detect and prevent fraud, cheating, Key abuse and multiple accounts, including by rate-limiting requests by IP address and device;",
            "to answer your questions, complaints and requests;",
            "to understand how the Platform is used and improve games and performance (using aggregated or de-identified data where possible); and",
            "to comply with law and lawful requests from authorities.",
          ],
        },
        "We do not sell your personal data. We do not use your personal data for targeted advertising in KHELO24 Original games.",
      ],
    },
    {
      id: "basis",
      title: "4. Consent and legal basis",
      body: [
        "We process your personal data on the basis of your **consent**, which you give when you sign up or continue to use the Platform after seeing this policy, and for the **legitimate uses** allowed by section 7 of the DPDP Act, such as complying with law, responding to legal claims and handling payments you have asked for.",
        "You can **withdraw your consent** at any time by writing to {{PRIVACY_EMAIL}} or deleting your account. Withdrawing consent does not affect processing already done. If you withdraw consent, we may not be able to keep providing the Platform to you, and we may still keep some records where the law requires.",
      ],
    },
    {
      id: "share",
      title: "5. Who we share data with",
      body: [
        "We share personal data only with service providers that help us run the Platform, under contracts that require them to protect it, and only as much as they need:",
        {
          ul: [
            "**Cloudflare, Inc.** — hosting, content delivery, security, server functions and databases for the Platform and Sun wallet.",
            "**Payment providers** — {{CARD_PROVIDER}}, PayPal, Google (Google Pay), Apple (Apple Pay) and {{CRYPTO_PROVIDER}} — to process payments and refunds. They handle your payment details under their own privacy policies.",
            "**{{OTP_PROVIDER}}** — to send login codes by SMS or email.",
            "**GameMonetize and its advertising partners** — when you open a third-party game, it is loaded from GameMonetize, which may collect device data, IP address and cookies and show ads under its own privacy policy. We do not send them your account, contact or wallet data.",
            "**Government and law enforcement** — where required by law or a valid legal order, or to protect the rights and safety of users and the Platform.",
            "**A buyer or successor** — if our business is merged, sold or restructured, subject to this policy.",
          ],
        },
        "Game Keys are issued by us and distributed through our short-drama partner {{PARTNER}}. KHELO24 and {{PARTNER}} accounts are separate: we do not receive your {{PARTNER}} account data and we do not send them your KHELO24 personal data.",
      ],
    },
    {
      id: "transfer",
      title: "6. Where data is stored",
      body: [
        "Our service providers, including Cloudflare and payment providers, may store or process data on servers outside India. Such transfers are made as permitted by the DPDP Act and will stop for any country the Government of India restricts.",
      ],
    },
    {
      id: "retention",
      title: "7. How long we keep data",
      body: [
        {
          ul: [
            "Account, wallet and game data: while your account is active. Guest accounts with no activity for [12] months may be deleted.",
            "Payment and Sun transaction records: for as long as tax, accounting and payment laws require (generally up to 8 years).",
            "Security and server logs: at least 1 year, as required by the Digital Personal Data Protection Rules, 2025, and then deleted unless another law requires longer.",
            "Support and grievance messages: up to [3] years after the matter is closed.",
          ],
        },
        "When data is no longer needed, we delete it or make it anonymous. Where the DPDP Rules require, we will tell you at least 48 hours before deleting data because of inactivity, so you can log in to keep your account.",
      ],
    },
    {
      id: "rights",
      title: "8. Your rights",
      body: [
        "Under the DPDP Act you have the right to:",
        {
          ul: [
            "**access** a summary of the personal data we hold about you and how we use it, and the parties we share it with;",
            "**correct, complete or update** inaccurate or incomplete data;",
            "**erase** your data that is no longer needed (for example by deleting your account), subject to records we must keep by law;",
            "**withdraw consent** at any time;",
            "**nominate** another person to exercise your rights if you die or become unable to do so; and",
            "**grievance redressal** — to complain to us, and if you are not satisfied, to the Data Protection Board of India.",
          ],
        },
        "To use these rights, email {{PRIVACY_EMAIL}} from the phone number or email linked to your account, or include your UID. We may need to verify your identity. We will reply within the time set by law and in any case within 90 days. You can also edit your nickname and avatar directly in My Profile.",
      ],
    },
    {
      id: "children",
      title: "9. Children",
      body: [
        "KHELO24 is only for people aged 18 and over. We do not knowingly collect personal data from anyone under 18 and do not track, behaviourally monitor or target ads at children. If we learn that we have collected data from a child, we will delete it and close the account. If you are a parent or guardian and believe your child is using KHELO24, contact {{PRIVACY_EMAIL}}.",
      ],
    },
    {
      id: "storage",
      title: "10. Cookies and local storage",
      body: [
        "KHELO24 uses your browser's local storage (not advertising cookies) to keep you logged in, remember your language, device ID, favourites, recently played games and game progress, and to cache your Sun balance. You can clear these in your browser settings, but you will be logged out and a guest account may be lost.",
        "Third-party games from GameMonetize may set their own cookies and similar technologies for ads and analytics. You can limit these through your browser or device settings.",
      ],
    },
    {
      id: "security",
      title: "11. Security",
      body: [
        "We use reasonable security safeguards, including encrypted connections (HTTPS), access controls, one-way hashing of Game Keys and device IDs, signed session tokens, rate limits and monitoring. No system is perfectly secure, so please keep your devices and OTPs safe.",
        "If a personal data breach happens, we will inform the Data Protection Board of India and affected users as required by the DPDP Act and Rules, and report to CERT-In where required.",
      ],
    },
    {
      id: "changes",
      title: "12. Changes to this policy",
      body: [
        "We may update this policy. We will post the new version here with a new \"Last updated\" date and tell you on the Platform about important changes. Where the law requires, we will ask for your consent again.",
        "This policy is available in English and Hindi. If there is any difference between the two, the English version applies.",
      ],
    },
    {
      id: "contact",
      title: "13. Contact and Grievance Officer",
      body: [
        "For privacy questions or to exercise your rights: {{PRIVACY_EMAIL}}.",
        "Grievance Officer: {{GRIEVANCE_NAME}}, {{GRIEVANCE_EMAIL}}, {{COMPANY}}, {{ADDRESS}}. We will acknowledge a complaint within 24 hours and aim to resolve it within 15 days.",
        "If you are not satisfied with our response, you may complain to the Data Protection Board of India.",
      ],
    },
  ],
};

export default privacy;
