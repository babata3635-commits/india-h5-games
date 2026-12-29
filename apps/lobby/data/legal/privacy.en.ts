import type { LegalDoc } from "./types";

const privacy: LegalDoc = {
  title: "Privacy Policy",
  intro:
    "This Privacy Policy explains what personal data SunQQ collects, why we collect it, who we share it with, and the choices and rights you have under India's Digital Personal Data Protection Act, 2023.",
  sections: [
    {
      id: "who",
      title: "1. Who we are",
      body: [
        "SunQQ is operated by **{{COMPANY}}**, {{ADDRESS}}. For the purposes of the Digital Personal Data Protection Act, 2023 (\"DPDP Act\") and its rules, we are the **Data Fiduciary** for the personal data described in this policy.",
        "This policy applies to the SunQQ website and app, SunQQ Original games, Sun wallet, Game Key redemption and payments. It does not apply to third-party games or websites, which have their own policies.",
      ],
    },
    {
      id: "collect",
      title: "2. Data we collect",
      body: [
        "We collect only what we need to run the Platform:",
        {
          ul: [
            "**Account data:** a user ID (UID), a random device or guest ID created by your browser, your nickname, avatar and bio, and the login method you used (username and password, email code or Google). Passwords are stored only in hashed form.",
            "**Contact data:** your email address, if you sign in with an email code or with Google, and the one-time codes (OTPs) we send to verify it. If we offer mobile sign-in, this also covers the mobile number you give us.",
            "**Wallet and game data:** your Sun balance and transaction history, Game Keys you redeem, items you use (such as revives or level skips), prediction game entries and results, game progress, scores, play time, favourites and recently played games.",
            "**Payment data (only if purchases are open and you buy something):** order ID, amount, currency, payment method, status and the reference returned by the payment provider. For cryptocurrency payments, the wallet address and transaction hash. We do **not** receive or store your full card number, CVV, card PIN or UPI PIN.",
            "**Technical data:** IP address, browser and device type, operating system, language setting, approximate location derived from your IP (country or region), and logs of requests made to our servers.",
            "**Communications:** messages you send us, for example support, refund or grievance requests.",
            "**Prize delivery data:** if you win a physical prize in a SunQQ event, the name, phone number and postal address you give us so that we can send it to you; if you win an online prize such as a membership or a mobile recharge, the account ID, phone number or email you ask us to top up.",
          ],
        },
        "**What other players can see:** your nickname, avatar, bio, player ID, level, Sun balance and game records are visible to other players. Please do not put personal details in your nickname or bio.",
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
            "to understand how the Platform is used and improve games and performance (using aggregated or de-identified data where possible);",
            "to verify event winners and deliver prizes, including sharing the delivery name, phone number and address with the courier that carries the parcel, or the account you gave us with the service that is topped up; and",
            "to comply with law and lawful requests from authorities.",
          ],
        },
        "We do not sell your personal data. We do not show targeted ads inside SunQQ Original games. When our own ads on other websites and apps bring you to SunQQ, we measure which ads work (see sections 5 and 10).",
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
            "**Payment providers** — {{CARD_PROVIDER}}, PayPal, Google (Google Pay), Apple (Apple Pay) and {{CRYPTO_PROVIDER}} — to process payments and refunds, only if purchases are open and you buy something. They handle your payment details under their own privacy policies.",
            "**{{OTP_PROVIDER}}** — to send login codes by email.",
            "**Google** — to confirm your account, only if you choose to sign in with Google.",
            "**Advertising measurement partners** — Meta (Facebook/Instagram), Google (Google Analytics and Google Ads) and TikTok, only when we run ads with them. When you arrive from one of our ads, sign up or redeem a Key, we send them a pseudonymous ID (a scrambled form of your account ID), your IP address, browser details, the ad click ID and, for a Key, the amount of Sun it added, so they can tell us which ads work. We do not send your name, phone number, email or wallet balance.",
            "**Advertisers on the Platform** — when you see or tap an ad, your browser may tell that advertiser (or the measurement service it uses, such as Meta) that the ad was shown or tapped. They receive your IP address, browser details, any cookies they have already set, and which ad it was. When you tap an ad, the link carries a random click ID. We do not send them your account ID, name, phone number, email or wallet balance.",
            "**Government and law enforcement** — where required by law or a valid legal order, or to protect the rights and safety of users and the Platform.",
            "**A buyer or successor** — if our business is merged, sold or restructured, subject to this policy.",
          ],
        },
        "Game Keys are issued by us and distributed through our short-drama partner {{PARTNER}}. SunQQ and {{PARTNER}} accounts are separate: we do not receive your {{PARTNER}} account data and we do not send them your SunQQ personal data.",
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
            "Account, wallet and game data: while your account is active. Guest accounts with no activity for 12 months may be deleted.",
            "Payment and Sun transaction records: for as long as tax, accounting and payment laws require (generally up to 8 years).",
            "Login codes and rate-limit records: about 2 days. Records of what we sent to advertising measurement partners: about 14 days. Other security and server logs: only as long as we need them to keep the Platform safe, or longer where the law requires.",
            "Support and grievance messages: up to 3 years after the matter is closed.",
            "Prize delivery data: until the prize is delivered and any dispute about it is closed. It is erased when you delete your account.",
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
        "To use these rights, email {{PRIVACY_EMAIL}} from the phone number or email linked to your account, or include your UID. We may need to verify your identity. We will reply within the time set by law and in any case within 90 days. You can also edit your nickname and avatar directly in My Profile, and delete a registered account there.",
      ],
    },
    {
      id: "children",
      title: "9. Children",
      body: [
        "SunQQ is only for people aged 18 and over. We do not knowingly collect personal data from anyone under 18 and do not track, behaviourally monitor or target ads at children. If we learn that we have collected data from a child, we will delete it and close the account. If you are a parent or guardian and believe your child is using SunQQ, contact {{PRIVACY_EMAIL}}.",
      ],
    },
    {
      id: "storage",
      title: "10. Cookies and local storage",
      body: [
        "SunQQ uses your browser's local storage (not advertising cookies) to keep you logged in, remember your language, device ID, favourites, recently played games and game progress, and to cache your Sun balance. You can clear these in your browser settings, but you will be logged out and a guest account may be lost.",
        "When we run ads, the Platform also loads measurement tags (pixels) from Meta, Google and TikTok. They set cookies (such as _fbp, _ga and _ttp) and we remember which link or ad brought you here for up to 90 days, so we can count sign-ups and visits per ad. You can block these cookies in your browser settings; the games keep working.",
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
