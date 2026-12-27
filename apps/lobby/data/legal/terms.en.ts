import type { LegalDoc } from "./types";

const terms: LegalDoc = {
  title: "Terms of Service",
  intro:
    "These Terms explain the rules for using SunQQ, including how Sun works, what you can and cannot do with it, and how payments and refunds are handled. Please read them carefully.",
  sections: [
    {
      id: "about",
      title: "1. About these Terms",
      body: [
        "SunQQ (the \"Platform\") is operated by **{{COMPANY}}**, a limited liability company registered in the United States with its principal office at {{ADDRESS}} (\"we\", \"us\", \"our\").",
        "By creating an account, logging in as a guest, redeeming a Game Key, making a purchase or playing any game on the Platform, you agree to these Terms of Service and to our Privacy Policy. If you do not agree, please do not use the Platform.",
        "These Terms are an electronic record under the Information Technology Act, 2000 and the rules made under it, and do not need a physical or digital signature.",
      ],
    },
    {
      id: "eligibility",
      title: "2. Who can use SunQQ",
      body: [
        "You must be **at least 18 years old** to use the Platform. SunQQ is not intended for children, and we do not knowingly allow anyone under 18 to create an account, buy Sun or take part in prediction games.",
        "The Platform is mainly intended for users in India, and we may limit access by country or region. You are responsible for making sure that your use of the Platform is lawful where you live.",
        "By using the Platform you confirm that you are 18 or older and legally able to enter into these Terms.",
      ],
    },
    {
      id: "accounts",
      title: "3. Your account",
      body: [
        "You can play as a **guest** (we create an account linked to your browser or device) or sign up with a **username and password**, your **email address** or your **Google account**. We may add mobile number sign-up later.",
        {
          ul: [
            "A guest account is stored on your browser or device. If you clear your browser data, change device or uninstall the app, a guest account and its Sun may be lost and cannot be recovered. Signing up helps protect your progress and Sun.",
            "You must give accurate information and keep it up to date.",
            "Keep your login details, one-time passwords (OTPs) and devices secure. You are responsible for activity on your account.",
            "One person may hold only one account. Creating multiple accounts to collect offers, bonuses or Sun is not allowed.",
            "Tell us immediately at {{SUPPORT_EMAIL}} if you think your account has been used without your permission.",
          ],
        },
      ],
    },
    {
      id: "sun",
      title: "4. Sun (virtual currency)",
      body: [
        "**Sun** is a virtual in-game currency that can only be used on SunQQ, for example to revive, skip a level, get extra moves or other items in SunQQ Original games, and to take part in Sun-only prediction games.",
        "You can get Sun only by: (a) redeeming a Game Key issued through our short-drama partner {{PARTNER}} or through our own promotions; (b) buying Sun on the Platform, if purchases are open (see section 6); or (c) as rewards, bonuses or prediction game results credited by the Platform.",
        "**Sun has no monetary value.** In particular:",
        {
          ul: [
            "Sun **cannot be withdrawn**, cashed out, or exchanged for money, goods, gift cards, cryptocurrency or anything else of value.",
            "Sun **cannot be sold, bought or traded** for money or anything of value, on or off the Platform. The only way to move Sun between accounts is the in-app **Friends gift** feature: you may gift Sun, free of charge, to players you have added as friends, within the daily limits shown in the app. Gifted Sun keeps all the restrictions in this section. Purchased Sun may not be gifted unless the app says otherwise. We may limit, pause or turn off gifting at any time, and may reverse gifts or suspend accounts involved in selling Sun, buying Sun, or collecting Sun from many accounts.",
            "Sun is not legal tender, not a deposit, not a stored-value instrument, and not a financial product or investment.",
            "Sun is licensed to you, not sold. You do not own Sun; you have a limited, personal, revocable right to use it on the Platform under these Terms.",
          ],
        },
        "Sun shown in your wallet is based on our server records. If Sun is credited by mistake (for example because of a bug, a duplicated transaction or fraud), we may correct or remove it.",
        "We may change the prices of items paid for in Sun, the amount of Sun included in an offer, or the ways Sun can be used. We will give reasonable notice of any change that materially affects Sun you have already bought.",
        "Sun in an account that is closed, or that is suspended for a breach of these Terms, may be forfeited. Unless required by law, no compensation is payable for unused Sun.",
      ],
    },
    {
      id: "keys",
      title: "5. Game Keys",
      body: [
        "A Game Key is a one-time code that adds a fixed amount of Sun to your wallet when redeemed. Game Keys are issued by us and distributed through {{PARTNER}} and our own promotions.",
        {
          ul: [
            "Each Game Key can be redeemed only once, on one account. Once redeemed it cannot be reversed or moved to another account.",
            "Game Keys have no cash value and may not be sold, resold or traded. Keys obtained by buying, selling, guessing, automated tools or fraud may be cancelled, together with any Sun credited from them.",
            "Keep your Game Keys private. We are not responsible for a Key that is lost, shared or used by someone else before you redeem it.",
            "{{PARTNER}} is a separate service with its own terms. SunQQ and {{PARTNER}} accounts are not linked, and we are not responsible for that service.",
          ],
        },
      ],
    },
    {
      id: "payments",
      title: "6. Buying Sun",
      body: [
        "**Purchases are currently closed: you cannot buy Sun with money at the moment.** The rest of this section and section 7 apply only if we open purchases.",
        "If purchases are open, you can pay with the methods shown at checkout, which may include debit or credit cards, UPI, PayPal, Google Pay, Apple Pay or cryptocurrency. Payments are handled by third-party payment providers (such as {{CARD_PROVIDER}}, PayPal, Google, Apple and {{CRYPTO_PROVIDER}}) under their own terms. We do not see or store your full card number, card PIN or UPI PIN.",
        {
          ul: [
            "Prices are shown in Indian Rupees (INR) unless stated otherwise and include applicable taxes where required by law.",
            "Sun is credited to your wallet once the payment provider confirms the payment, normally within a few minutes.",
            "Introductory offers (such as a first top-up bonus) are limited to one per person, account, device and payment method.",
            "**Cryptocurrency payments:** crypto payments are irreversible, may carry network fees, and the amount of crypto needed is fixed at the time you start the payment. Paying the wrong amount, on the wrong network or to an expired address can result in loss that we may not be able to recover. Crypto payment may not be available to all users and may be withdrawn at any time where required by law.",
            "You must use a payment method that you are authorised to use. We may refuse or cancel any order we reasonably believe is fraudulent or unauthorised.",
          ],
        },
      ],
    },
    {
      id: "refunds",
      title: "7. Refunds and cancellations",
      body: [
        "Sun is digital content that is delivered to your wallet immediately. **Once Sun has been credited, the purchase generally cannot be cancelled or refunded**, except in the cases below or where the law requires otherwise.",
        "We will refund a purchase if:",
        {
          ul: [
            "you were charged but the Sun was not credited to your account and we cannot credit it;",
            "you were charged more than once for the same order;",
            "the payment was made without your authorisation and you report it promptly; or",
            "a technical error on our side caused you to be charged the wrong amount.",
          ],
        },
        "To request a refund, email {{SUPPORT_EMAIL}} within **7 days** of the payment with your account UID, order ID, date, amount and payment method. We will acknowledge your request within 48 hours and tell you the outcome within 15 days.",
        "Approved refunds are made to the original payment method. Card, PayPal, Google Pay and Apple Pay refunds usually reach you within 5–10 business days depending on your bank or provider. Cryptocurrency refunds are sent to a wallet address you confirm, in the same cryptocurrency, for the amount we received minus network fees.",
        "If a refund is made, the Sun from that purchase (and any bonus Sun linked to it) will be removed from your wallet. If you have already spent it, we may deduct the same amount from Sun you receive later, or decline the refund where the law allows.",
        "If you raise a chargeback or payment dispute without contacting us first, we may suspend the account while it is investigated.",
      ],
    },
    {
      id: "prediction",
      title: "8. Prediction games",
      body: [
        "Some SunQQ games let you predict an outcome using Sun. These games are for entertainment only.",
        {
          ul: [
            "Prediction games can be played **only with Sun**. You cannot pay money, cryptocurrency or anything else to enter.",
            "Any reward is paid **only in Sun**, which has no monetary value and cannot be withdrawn, cashed out or transferred (see section 4). No cash, prizes or other monetary enrichment are offered.",
            "Results are worked out on our servers using the rules shown in each game. We do not change results for individual players.",
            "If a game is interrupted, cancelled or settled wrongly because of a technical fault, we may cancel the round and return the Sun used to enter it, or correct the result.",
            "We do not offer online money games, betting or gambling. We may change, limit or remove prediction games at any time, including to comply with the Promotion and Regulation of Online Gaming Act, 2025 and rules made under it.",
          ],
        },
      ],
    },
    {
      id: "events",
      title: "9. Events and prizes",
      body: [
        "From time to time we run events in which registered players can win Sun or listed prizes, such as a membership or a mobile recharge. The dates, prizes and chances shown in the event on the Platform apply together with these Terms.",
        {
          ul: [
            "Entries are earned by playing games or watching videos, as shown in the event. Entries **cannot be bought with money**, and prediction games do not count towards them.",
            "Each person may take part with one account and one device only, within the daily limits shown in the event.",
            "Listed prizes are limited in number. If a prize has run out, you receive Sun instead.",
            "To receive a prize, add your delivery or account details under **My prizes**. Prizes cannot be transferred to another person or exchanged for cash.",
            "We may refuse a prize if we reasonably find cheating, multiple accounts or another breach of these Terms. We may change or end an event early.",
            "Unless we say otherwise, the companies whose products are offered as prizes do not sponsor or run our events.",
          ],
        },
      ],
    },
    {
      id: "responsible",
      title: "10. Responsible play",
      body: [
        "Games should be fun. Please play in moderation.",
        {
          ul: [
            "Take regular breaks and set yourself a time limit.",
            "Only spend what you can comfortably afford on Sun. Sun cannot be turned back into money.",
            "Never play to try to make money. SunQQ does not pay out cash.",
            "If you feel that gaming is affecting your sleep, studies, work, money or relationships, stop and talk to someone you trust or a qualified professional.",
            "You can ask us at {{SUPPORT_EMAIL}} to limit purchases on your account or to close it for a period of your choice. We will apply it as soon as reasonably possible.",
          ],
        },
      ],
    },
    {
      id: "third-party",
      title: "11. Third-party ads and links",
      body: [
        "All games on the Platform are made by SunQQ. The Platform may show advertisements and links to third-party websites or services, which may collect information as described in their own terms and privacy policies.",
        "We do not control and are not responsible for third-party ads, websites or services, including their content, availability or data practices.",
      ],
    },
    {
      id: "conduct",
      title: "12. Rules of conduct",
      body: [
        "You agree not to:",
        {
          ul: [
            "cheat, use bots, scripts, modified clients, emulators or any tool to automate play or gain an unfair advantage;",
            "exploit bugs or glitches, or fail to report them when you find them;",
            "create multiple accounts, or use someone else's account, to collect Sun, Keys or offers;",
            "buy, sell, trade or advertise Sun, Game Keys or accounts;",
            "interfere with, overload, scan or attack the Platform or its servers, or reverse engineer any part of it except where the law allows;",
            "upload or share content (such as nicknames) that is unlawful, abusive, hateful, sexual, misleading, or that infringes anyone's rights; or",
            "use the Platform for any unlawful purpose.",
          ],
        },
      ],
    },
    {
      id: "ip",
      title: "13. Intellectual property",
      body: [
        "The Platform, SunQQ Original games, artwork, music, text, logos and software are owned by us or our licensors and are protected by law. We give you a limited, personal, non-exclusive, non-transferable, revocable licence to use them for personal, non-commercial play under these Terms.",
        "Some parts of the Platform use open-source software and assets under their own licences. Third-party game names and trademarks belong to their owners.",
      ],
    },
    {
      id: "suspension",
      title: "14. Suspension and closing accounts",
      body: [
        "We may suspend or close your account, cancel Sun or Keys, or limit features if you break these Terms, if we reasonably suspect fraud or misuse, or if the law requires it. Where reasonable we will tell you why and give you a chance to respond.",
        "You can stop using the Platform at any time and delete a registered account in My Profile, or ask us to delete your account at {{PRIVACY_EMAIL}}. Unused Sun is forfeited when an account is deleted.",
        "We may change, suspend or stop any game or part of the Platform. If we permanently close the whole Platform, we will give at least 30 days' notice on the Platform.",
      ],
    },
    {
      id: "liability",
      title: "15. Disclaimers and limitation of liability",
      body: [
        "The Platform is provided \"as is\" and \"as available\". We try to keep it running smoothly, but we do not promise that it will always be available, error-free or secure, or that any game or feature will always be offered.",
        "To the extent permitted by law, we are not liable for any indirect or consequential loss, loss of data or loss of virtual items caused by events outside our reasonable control. Our total liability to you for any claim relating to the Platform is limited to the amount you paid us in the 6 months before the claim.",
        "Nothing in these Terms limits any rights you have as a consumer under the Consumer Protection Act, 2019 or any liability that cannot be limited by law.",
      ],
    },
    {
      id: "changes",
      title: "16. Changes to these Terms",
      body: [
        "We may update these Terms from time to time. We will post the new version on this page with a new \"Last updated\" date and, for important changes, tell you on the Platform before they take effect. If you keep using the Platform after the changes take effect, you accept the updated Terms.",
      ],
    },
    {
      id: "law",
      title: "17. Governing law and disputes",
      body: [
        "These Terms are governed by the laws of India. Please contact us first so we can try to resolve any problem. Subject to that, the competent courts in India have jurisdiction, without affecting your right to approach a consumer commission under the Consumer Protection Act, 2019.",
        "These Terms are available in English and Hindi. If there is any difference between the two, the English version applies.",
      ],
    },
    {
      id: "grievance",
      title: "18. Grievance Officer and contact",
      body: [
        "In line with the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 and the Consumer Protection (E-Commerce) Rules, 2020, our Grievance Officer is:",
        {
          ul: [
            "Name: {{GRIEVANCE_NAME}}",
            "Email: {{GRIEVANCE_EMAIL}}",
            "Address: {{COMPANY}}, {{ADDRESS}}",
          ],
        },
        "We will acknowledge a complaint within 24 hours and aim to resolve it within 15 days. For general help, write to {{SUPPORT_EMAIL}}.",
      ],
    },
  ],
};

export default terms;
