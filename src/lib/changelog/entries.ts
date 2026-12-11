// User-facing changelog, newest first. Both languages are required (entries.test.ts enforces it).
export type ChangelogEntry = {
  version: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  items: { en: string[]; ro: string[] };
};

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "0.48.1",
    date: "2026-12-12",
    items: {
      en: ["New shops are imported faster: product pictures are now downloaded alongside the imports instead of between them."],
      ro: ["Magazinele noi sunt importate mai repede: pozele produselor se descarcă acum în paralel cu importurile, nu între ele."],
    },
  },
  {
    version: "0.48.0",
    date: "2026-12-11",
    items: {
      en: ["Links to Pretzuri pages now show a proper title, description and picture when shared; shop and home descriptions are more informative."],
      ro: ["Linkurile către paginile Pretzuri arată acum titlu, descriere și imagine când sunt distribuite; descrierile paginilor de magazin și ale paginii principale sunt mai informative."],
    },
  },
  {
    version: "0.47.1",
    date: "2026-12-11",
    items: {
      en: ["Filter checkboxes in long scrolling lists are shown whole again; product pictures appear soon after a shop is imported."],
      ro: ["Căsuțele de filtrare din listele lungi cu derulare se văd din nou întregi; pozele produselor apar la scurt timp după importul unui magazin."],
    },
  },
  {
    version: "0.47.0",
    date: "2026-12-11",
    items: {
      en: [
        "Offers from shops in the Profitshare affiliate network can now be imported; their links are marked \"Affiliate link\".",
        "A shop now appears at most once per product, with its cheapest variant.",
        "Offers from shops in the 2Performant affiliate network can now be imported too, also marked \"Affiliate link\".",
      ],
      ro: [
        "Ofertele magazinelor din rețeaua de afiliere Profitshare pot fi importate acum; linkurile lor sunt marcate „Link afiliat”.",
        "Un magazin apare acum cel mult o dată pe pagina unui produs, cu varianta lui cea mai ieftină.",
        "Pot fi importate acum și ofertele magazinelor din rețeaua de afiliere 2Performant, marcate tot „Link afiliat”.",
      ],
    },
  },
  {
    version: "0.46.0",
    date: "2026-12-09",
    items: {
      en: ["While the catalog holds only test data, every page clearly says \"Demo catalog\"."],
      ro: ["Cât timp catalogul conține doar date de test, fiecare pagină arată clar „Catalog demonstrativ”."],
    },
  },
  {
    version: "0.45.0",
    date: "2026-12-09",
    items: {
      en: ["Contact form: new \"Partnership\" topic for shops and affiliate networks that want their offers listed."],
      ro: ["Formularul de contact: subiect nou „Parteneriat” pentru magazinele și rețelele de afiliere care vor să-și listeze ofertele."],
    },
  },
  {
    version: "0.44.0",
    date: "2026-12-09",
    items: {
      en: ["New \"About us\" page: what Pretzuri does, where offers come from, how the site is funded and how to reach us."],
      ro: ["Pagină nouă „Despre noi”: ce face Pretzuri, de unde vin ofertele, cum se susține site-ul și cum ne poți contacta."],
    },
  },
  {
    version: "0.43.0",
    date: "2026-12-09",
    items: {
      en: ["Admin: the operator gets an email when a scheduled job fails or stops running, and again when it recovers."],
      ro: ["Admin: operatorul primește un email când o sarcină programată eșuează sau nu mai rulează și din nou când își revine."],
    },
  },
  {
    version: "0.42.0",
    date: "2026-12-09",
    items: {
      en: ["A search with no results now suggests the main categories, or offers to search again without the filters."],
      ro: ["O căutare fără rezultate îți propune acum categoriile principale sau să cauți din nou fără filtre."],
    },
  },
  {
    version: "0.41.1",
    date: "2026-12-08",
    items: {
      en: ["Search, category filters and suggestions no longer fail on links with invisible control characters."],
      ro: ["Căutarea, filtrele de categorie și sugestiile nu mai dau eroare la linkuri cu caractere de control invizibile."],
    },
  },
  {
    version: "0.41.0",
    date: "2026-12-08",
    items: {
      en: ["Admin: the dashboard shows every scheduled job with its last run and flags failed or late ones."],
      ro: ["Admin: panoul arată fiecare sarcină programată cu ultima rulare și le semnalează pe cele eșuate sau întârziate."],
    },
  },
  {
    version: "0.40.0",
    date: "2026-12-08",
    items: {
      en: [
        "A link with unreadable characters now opens a short page in your language with a way back to the home page, instead of a plain error.",
        "Admin: set a product's category and brand on its page; the data-quality report links straight to the field.",
      ],
      ro: [
        "Un link cu caractere care nu pot fi citite deschide acum o pagină scurtă în limba ta, cu link spre pagina principală, în loc de o eroare simplă.",
        "Admin: categoria și brandul unui produs se setează din pagina lui; raportul de calitate duce direct la câmpul de corectat.",
      ],
    },
  },
  {
    version: "0.39.2",
    date: "2026-12-08",
    items: {
      en: [
        "Price drops pages load faster: the list of current drops is rebuilt every 15 minutes, and each drop is still checked against the shop's current price.",
      ],
      ro: [
        "Paginile cu reduceri se încarcă mai repede: lista reducerilor curente se reface la 15 minute, iar fiecare reducere e verificată în continuare cu prețul actual al magazinului.",
      ],
    },
  },
  {
    version: "0.39.1",
    date: "2026-12-08",
    items: {
      en: ["Faster price drop categories on the home page with a large catalog."],
      ro: ["Categoriile cu reduceri de pe pagina principală se încarcă mai repede când catalogul e mare."],
    },
  },
  {
    version: "0.39.0",
    date: "2026-12-08",
    items: {
      en: [
        "My alerts: a small 30-day lowest-price chart for each alert.",
        "Product pages: compare the product with a similar one in one click.",
      ],
      ro: [
        "Alertele mele: un mic grafic cu cel mai mic preț din ultimele 30 de zile la fiecare alertă.",
        "Paginile de produs: compari produsul cu unul similar dintr-un clic.",
      ],
    },
  },
  {
    version: "0.38.0",
    date: "2026-12-08",
    items: {
      en: [
        "Shop pages: how the approved review ratings are spread from 5 to 1 stars.",
        "Home page: the categories with the most current price drops, each linking to its drops.",
      ],
      ro: [
        "Paginile de magazin: cum se împart notele din recenziile aprobate, de la 5 la 1 stea.",
        "Pagina principală: categoriile cu cele mai multe reduceri acum, fiecare cu link către reducerile ei.",
      ],
    },
  },
  {
    version: "0.37.0",
    date: "2026-12-08",
    items: {
      en: ["Compare page: share the comparison (the link opens the same products)."],
      ro: ["Pagina de comparare: distribui comparația (linkul deschide aceleași produse)."],
    },
  },
  {
    version: "0.36.0",
    date: "2026-12-08",
    items: {
      en: ["Shop pages: on how many of its products also sold elsewhere the shop has the lowest total price."],
      ro: ["Paginile de magazin: la câte dintre produsele vândute și de alte magazine are magazinul cel mai mic preț total."],
    },
  },
  {
    version: "0.35.0",
    date: "2026-12-08",
    items: {
      en: ["Favorites: create or edit a product's price alert in one click; the alert form opens on the product page."],
      ro: ["Favorite: creezi sau modifici alerta de preț a unui produs dintr-un clic; formularul se deschide pe pagina produsului."],
    },
  },
  {
    version: "0.34.0",
    date: "2026-12-08",
    items: {
      en: ["Brand pages: all listed products of a brand, with price filter and sorting; linked from the product page."],
      ro: ["Pagini de brand: toate produsele listate ale unui brand, cu filtru de preț și ordonare; link din pagina de produs."],
    },
  },
  {
    version: "0.33.0",
    date: "2026-12-08",
    items: {
      en: [
        "Product pages: when the offers were last updated from the shops' feeds.",
        "Category pages: a link to the category's price drops, when there are any.",
      ],
      ro: [
        "Paginile de produs: când au fost actualizate ultima dată ofertele din feedurile magazinelor.",
        "Paginile de categorie: link către reducerile de preț din categorie, când există.",
      ],
    },
  },
  {
    version: "0.32.0",
    date: "2026-12-08",
    items: {
      en: ["Favorites: sort by recently added, biggest drop since added, price or product."],
      ro: ["Favorite: ordonezi după adăugate recent, cele mai mari scăderi de când le-ai adăugat, preț sau produs."],
    },
  },
  {
    version: "0.31.0",
    date: "2026-12-08",
    items: {
      en: ["Favorites: see how the lowest price changed since you added each product (for products added from now on)."],
      ro: ["Favorite: vezi cum s-a schimbat cel mai mic preț de când ai adăugat fiecare produs (pentru produsele adăugate de acum înainte)."],
    },
  },
  {
    version: "0.30.0",
    date: "2026-12-08",
    items: {
      en: ["My alerts: filter by active, paused or notified, and sort by newest, closest to the target price or product."],
      ro: ["Alertele mele: filtrezi după active, în pauză sau cu notificări trimise și ordonezi după cele mai noi, cele mai aproape de prețul țintă sau după produs."],
    },
  },
  {
    version: "0.29.0",
    date: "2026-12-08",
    items: {
      en: ["Product pages: download the price history of the period shown as a CSV file."],
      ro: ["Paginile de produs: poți descărca istoricul de preț al perioadei afișate ca fișier CSV."],
    },
  },
  {
    version: "0.28.0",
    date: "2026-12-08",
    items: {
      en: ["Signed in, the home page shows the products you viewed recently, with a link to your full history."],
      ro: ["Când ești autentificat, prima pagină arată produsele văzute recent, cu link spre tot istoricul."],
    },
  },
  {
    version: "0.27.0",
    date: "2026-12-08",
    items: {
      en: ["Follow price drops in any feed reader: the price drops page now has an Atom feed, with the same rules and wording as the page."],
      ro: ["Urmărește reducerile în orice cititor de feeduri: pagina de reduceri are acum un feed Atom, cu aceleași reguli și formulări ca pagina."],
    },
  },
  {
    version: "0.26.0",
    date: "2026-12-08",
    items: {
      en: ["New price alert types: \"on any price drop\" (at least 1 leu and 1% lower than the price you last saw) and \"when it is back in stock\" (one notification, then the alert switches itself off)."],
      ro: ["Tipuri noi de alerte de preț: „la orice scădere de preț” (cu cel puțin 1 leu și 1% sub prețul văzut ultima dată) și „când revine în stoc” (o singură notificare, apoi alerta se oprește)."],
    },
  },
  {
    version: "0.25.0",
    date: "2026-12-08",
    items: {
      en: ["Search understands phrase synonyms: for example \"placa video\" also finds \"GPU\" and \"placa grafica\", and \"masina de spalat vase\" also finds \"dishwasher\"."],
      ro: ["Căutarea înțelege sinonime pe expresii: de exemplu „placa video” găsește și „GPU” și „placa grafica”, iar „masina de spalat vase” găsește și „dishwasher”."],
    },
  },
  {
    version: "0.24.0",
    date: "2026-12-08",
    items: {
      en: ["Searches that find nothing are counted per day, anonymously, so we can teach search the words people use. The privacy policy explains what is kept (no personal data, 90 days)."],
      ro: ["Căutările care nu găsesc nimic sunt numărate zilnic, anonim, ca să învățăm căutarea cuvintele folosite de oameni. Politica de confidențialitate explică ce păstrăm (fără date personale, 90 de zile)."],
    },
  },
  {
    version: "0.23.0",
    date: "2026-12-08",
    items: {
      en: ["Shop feeds are monitored: when an import fails or stops running, we are notified by email and fix it sooner."],
      ro: ["Feedurile magazinelor sunt monitorizate: când un import eșuează sau nu mai rulează, primim un email și reparăm mai repede."],
    },
  },
  {
    version: "0.22.0",
    date: "2026-12-08",
    items: {
      en: ["Share button on product pages: opens your device's share menu, or copies the link where that is not available."],
      ro: ["Buton „Distribuie” pe paginile de produs: deschide meniul de partajare al dispozitivului sau copiază linkul unde acesta nu există."],
    },
  },
  {
    version: "0.21.0",
    date: "2026-12-08",
    items: {
      en: ["Product pages show similar products from the same category, below the product details."],
      ro: ["Paginile de produs arată produse similare din aceeași categorie, sub detaliile produsului."],
    },
  },
  {
    version: "0.20.0",
    date: "2026-12-08",
    items: {
      en: ["Shop pages list the shop's products with that shop's own price and shipping, cheapest first."],
      ro: ["Paginile de magazin listează produsele magazinului, cu prețul și transportul lui, de la cel mai mic preț."],
    },
  },
  {
    version: "0.19.0",
    date: "2026-12-08",
    items: {
      en: ["New listing filters: \"In stock only\" and \"Free shipping\". Combined with a shop filter, they apply to that shop's offer."],
      ro: ["Filtre noi în listări: „Doar în stoc” și „Transport gratuit”. Împreună cu filtrul de magazin, se aplică ofertei acelui magazin."],
    },
  },
  {
    version: "0.18.2",
    date: "2026-12-08",
    items: {
      en: ["The Categories menu closes with Escape or a click outside it; form field borders have more contrast."],
      ro: ["Meniul Categorii se închide cu Escape sau cu un clic în afara lui; marginile câmpurilor de formular au mai mult contrast."],
    },
  },
  {
    version: "0.18.1",
    date: "2026-12-08",
    items: {
      en: ["Shop pages show a breadcrumb trail; search engines get more accurate product price data."],
      ro: ["Paginile de magazin afișează calea de navigare; motoarele de căutare primesc date de preț mai exacte despre produse."],
    },
  },
  {
    version: "0.18.0",
    date: "2026-12-08",
    items: {
      en: ["Search understands synonyms: \"smartphone\" also finds phones listed as \"telefon\", \"notebook\" finds laptops, \"tv\" finds televisions, and so on."],
      ro: ["Căutarea înțelege sinonime: „smartphone” găsește și telefoanele listate ca „telefon”, „notebook” găsește laptopuri, „tv” găsește televizoare și așa mai departe."],
    },
  },
  {
    version: "0.17.0",
    date: "2026-12-08",
    items: {
      en: ["Admin: a \"Feed health\" overview shows, per feed, the last runs' trend and signals such as a failed or late import, a sudden drop in rows, many invalid rows or unmapped categories."],
      ro: ["Administrare: o secțiune „Starea feed-urilor” arată, pentru fiecare feed, tendința ultimelor rulări și semnale precum un import eșuat sau întârziat, o scădere bruscă a rândurilor, multe rânduri invalide sau categorii nemapate."],
    },
  },
  {
    version: "0.16.3",
    date: "2026-12-08",
    items: {
      en: ["Product pages and listings show their first images sooner."],
      ro: ["Paginile de produs și listările își afișează mai repede primele imagini."],
    },
  },
  {
    version: "0.16.2",
    date: "2026-12-08",
    items: {
      en: ["\"Download my data\" now always includes every favorite, viewed product and report, even beyond 1000 entries."],
      ro: ["„Descarcă datele mele” include mereu toate favoritele, produsele văzute și raportările, chiar și peste 1000 de înregistrări."],
    },
  },
  {
    version: "0.16.1",
    date: "2026-12-08",
    items: {
      en: [
        "The price history chart now always includes the latest price changes, even for products with a very long history.",
        "The sitemap for search engines is split into smaller files, so every product can be listed.",
      ],
      ro: [
        "Graficul istoricului de preț include mereu cele mai recente schimbări de preț, chiar și la produsele cu un istoric foarte lung.",
        "Harta site-ului pentru motoarele de căutare este împărțită în fișiere mai mici, ca să poată fi listat fiecare produs.",
      ],
    },
  },
  {
    version: "0.16.0",
    date: "2026-12-08",
    items: {
      en: [
        "Price alerts by email can come once a day: turn on \"Once a day, in one email\" in your account and every triggered alert arrives at 8:00 in a single email. Push notifications stay immediate.",
      ],
      ro: [
        "Alertele de preț pe email pot veni o dată pe zi: activează „O dată pe zi, într-un singur email” în cont și toate alertele declanșate sosesc la ora 8:00 într-un singur email. Notificările push rămân imediate.",
      ],
    },
  },
  {
    version: "0.15.0",
    date: "2026-12-08",
    items: {
      en: ["Category pages open with a short summary: how many products and shops we compare there and the price range."],
      ro: ["Paginile de categorie încep cu un rezumat: câte produse și magazine comparăm acolo și intervalul de prețuri."],
    },
  },
  {
    version: "0.14.4",
    date: "2026-12-08",
    items: {
      en: ["Wide tables (compare, admin) scroll inside their box on phones instead of widening the whole page."],
      ro: ["Tabelele late (comparație, administrare) se derulează în interiorul lor pe telefon, fără să lățească toată pagina."],
    },
  },
  {
    version: "0.14.3",
    date: "2026-12-08",
    items: {
      en: [
        "Screen readers announce review ratings as \"4 of 5 stars\" instead of reading the star symbols.",
        "Very long words in reviews and descriptions wrap on phones instead of widening the page.",
      ],
      ro: [
        "Cititoarele de ecran anunță ratingul recenziilor ca „4 din 5 stele”, nu simbolurile stelelor.",
        "Cuvintele foarte lungi din recenzii și descrieri se rup pe telefon, în loc să lățească pagina.",
      ],
    },
  },
  {
    version: "0.14.2",
    date: "2026-12-08",
    items: {
      en: ["Price alerts accept prices written the way we show them, such as \"1.234,50 lei\"."],
      ro: ["Alertele de preț acceptă prețuri scrise cum le afișăm, de exemplu „1.234,50 lei”."],
    },
  },
  {
    version: "0.14.1",
    date: "2026-12-08",
    items: {
      en: ["Search engines get the product description and the site name in the page's structured data."],
      ro: ["Motoarele de căutare primesc descrierea produsului și numele site-ului în datele structurate ale paginii."],
    },
  },
  {
    version: "0.14.0",
    date: "2026-12-08",
    items: {
      en: [
        "Shop pages show delivery facts from the shop's offers: how many have free delivery, the delivery cost range and the delivery time stated most often.",
        "Delivery times read \"delivery in 1-2 working days\" instead of just \"delivery in 1-2\".",
      ],
      ro: [
        "Paginile magazinelor arată informații de livrare din ofertele magazinului: câte au livrare gratuită, intervalul costului de livrare și termenul indicat cel mai des.",
        "Termenele de livrare apar ca „livrare în 1-2 zile lucrătoare”, nu doar „livrare în 1-2”.",
      ],
    },
  },
  {
    version: "0.13.0",
    date: "2026-12-08",
    items: {
      en: [
        "Compare: specs that differ between the products are highlighted, with a \"Show differences only\" switch, and the lowest price is marked.",
      ],
      ro: [
        "Comparație: caracteristicile care diferă între produse sunt evidențiate, cu opțiunea „Arată doar diferențele”, iar cel mai mic preț este marcat.",
      ],
    },
  },
  {
    version: "0.12.0",
    date: "2026-12-08",
    items: {
      en: [
        "Search suggestions while you type: matching products with their lowest price and matching categories, usable with the keyboard (arrows, Enter, Esc) and screen readers.",
      ],
      ro: [
        "Sugestii în căutare pe măsură ce scrii: produse potrivite cu cel mai mic preț și categorii potrivite, utilizabile din tastatură (săgeți, Enter, Esc) și cu cititoare de ecran.",
      ],
    },
  },
  {
    version: "0.11.0",
    date: "2026-12-08",
    items: {
      en: [
        "New \"Price drops\" page: products whose price fell below their lowest price of the previous 30 days, by category, sortable by date, percentage or price.",
        "The home page now lists only real price drops (by the 30-day lowest price rule), not offers that merely carry a shop's \"old price\".",
        "The \"lowest price in the last N days\" note now counts the days we tracked the offer before the price change.",
      ],
      ro: [
        "Pagina nouă „Reduceri”: produse al căror preț a scăzut sub cel mai mic preț din cele 30 de zile dinainte, pe categorii, ordonate după dată, procent sau preț.",
        "Prima pagină arată acum doar reduceri reale (după regula prețului minim din 30 de zile), nu oferte care au doar un „preț vechi” de la magazin.",
        "Mențiunea „cel mai mic preț din ultimele N zile” numără acum zilele în care am urmărit oferta înainte de schimbarea prețului.",
      ],
    },
  },
  {
    version: "0.10.0",
    date: "2026-12-06",
    items: {
      en: [
        "When you report a review you get an email confirming we received it, and another with our decision and the reasons.",
        "If your review is rejected or removed, you get the reasons by email, with the ways to contest the decision.",
        "Privacy policy updated (DSA emails, kept for 180 days).",
      ],
      ro: [
        "Când raportezi o recenzie primești un email că am primit raportarea și apoi unul cu decizia noastră și motivarea.",
        "Dacă recenzia ta este respinsă sau eliminată, primești motivarea pe email, împreună cu căile de contestare.",
        "Politica de confidențialitate actualizată (emailurile DSA, păstrate 180 de zile).",
      ],
    },
  },
  {
    version: "0.9.2",
    date: "2026-12-06",
    items: {
      en: ["Keyboard users can skip the header: the first Tab shows a \"Skip to content\" link."],
      ro: ["Cine folosește tastatura poate sări peste antet: primul Tab afișează linkul „Sari la conținut”."],
    },
  },
  {
    version: "0.9.1",
    date: "2026-12-06",
    items: {
      en: ["Tidier header on phones: it now takes two rows instead of three (shorter \"Account\" label on narrow screens)."],
      ro: ["Antet mai compact pe telefon: ocupă două rânduri în loc de trei (eticheta mai scurtă „Cont” pe ecranele înguste)."],
    },
  },
  {
    version: "0.9.0",
    date: "2026-12-06",
    items: {
      en: [
        "Smarter search: unfinished words work (\"iphon\" finds iPhones), \"laptop\" finds every laptop, and small typos (\"samsng\") still find results when nothing matches exactly.",
      ],
      ro: [
        "Căutare mai bună: merg și cuvintele neterminate („iphon” găsește iPhone-uri), „laptop” găsește toate laptopurile, iar greșelile mici de tastare („samsng”) găsesc totuși rezultate când nimic nu se potrivește exact.",
      ],
    },
  },
  {
    version: "0.8.0",
    date: "2026-12-05",
    items: {
      en: [
        "Price alert emails have a \"Turn off this alert\" link that works without signing in, and mail apps can show a one-click unsubscribe button.",
      ],
      ro: [
        "Emailurile cu alerte de preț au un link „Oprește această alertă” care funcționează fără să intri în cont, iar aplicațiile de email pot afișa un buton de dezabonare dintr-un clic.",
      ],
    },
  },
  {
    version: "0.7.1",
    date: "2026-12-05",
    items: {
      en: ["Pages load faster: each page now sends only the texts its interactive parts need (about 40% less HTML)."],
      ro: ["Paginile se încarcă mai repede: fiecare pagină trimite acum doar textele de care au nevoie părțile interactive (cu aproximativ 40% mai puțin HTML)."],
    },
  },
  {
    version: "0.7.0",
    date: "2026-12-05",
    items: {
      en: [
        "Pretzuri moves to pretzuri.ro.",
        "Romanian is always the default language; a RO/EN switch in the header changes it.",
        "Sign-in with email and password is now the default; you can create an account with a password, reset a forgotten password, or still sign in with an email code.",
        "The price alert button is easier to find: \"Notify me when the price drops\" on every product page.",
        "Plain http:// addresses now redirect to https://.",
      ],
      ro: [
        "Pretzuri se mută pe pretzuri.ro.",
        "Româna este mereu limba implicită; o schimbi din comutatorul RO/EN din antet.",
        "Autentificarea cu email și parolă este acum cea implicită; poți crea cont cu parolă, îți poți reseta parola uitată sau poți intra în continuare cu un cod pe email.",
        "Butonul pentru alertele de preț se găsește mai ușor: „Anunță-mă când scade prețul”, pe pagina fiecărui produs.",
        "Adresele http:// te trimit acum automat la https://.",
      ],
    },
  },
  {
    version: "0.6.0",
    date: "2026-12-04",
    items: {
      en: [
        "Price history chart: choose the period (7D, 30D, 3M, 6M, 1Y, All) and see the lowest, average and highest price for it.",
        "\"Install the app\" button in the footer (on iPhone and iPad it explains how to add Pretzuri to the Home Screen).",
        "A page number past the last page of results now opens the last page instead of \"no results\".",
        "Price alert emails and notifications show prices exactly as the site does.",
      ],
      ro: [
        "Graficul istoricului de preț: alegi perioada (7Z, 30Z, 3L, 6L, 1A, Tot) și vezi prețul minim, mediu și maxim pentru ea.",
        "Buton „Instalează aplicația” în subsolul paginii (pe iPhone și iPad explică cum adaugi Pretzuri pe ecranul principal).",
        "Un număr de pagină după ultima pagină de rezultate deschide acum ultima pagină, nu „niciun rezultat”.",
        "Emailurile și notificările pentru alertele de preț afișează prețurile exact ca pe site.",
      ],
    },
  },
  {
    version: "0.5.0",
    date: "2026-12-01",
    items: {
      en: [
        "New contact form (/contact) for every request: the operator's identification details, personal data, notices of illegal content, authorities, complaints and security issues. The reason is mandatory.",
        "The legal pages no longer publish the operator's name, address or email; they link to the contact form instead.",
      ],
      ro: [
        "Formular de contact nou (/contact) pentru orice solicitare: datele de identificare ale operatorului, date personale, semnalări de conținut ilegal, autorități, reclamații și probleme de securitate. Motivul este obligatoriu.",
        "Paginile legale nu mai publică numele, adresa sau emailul operatorului; trimit în schimb la formularul de contact.",
      ],
    },
  },
  {
    version: "0.4.0",
    date: "2026-12-01",
    items: {
      en: [
        "New pages: \"Cookies\" (every cookie and browser storage item we use) and \"Legal information and contact\" (who runs Pretzuri, how to report illegal content, consumer protection links).",
        "The privacy policy and terms were rewritten: Pretzuri is a free service run by a private individual; they now cover transfers outside the EU, the minimum age (16), security, complaints and users from other countries.",
        "The footer links the new pages and ANPC.",
        "Sign-in security logs are now deleted automatically after 90 days.",
      ],
      ro: [
        "Pagini noi: „Cookie-uri” (fiecare cookie și element salvat în browser) și „Informații legale și contact” (cine administrează Pretzuri, cum semnalezi conținut ilegal, linkuri pentru protecția consumatorilor).",
        "Politica de confidențialitate și termenii au fost rescriși: Pretzuri este un serviciu gratuit oferit de o persoană fizică; acoperă acum transferurile în afara UE, vârsta minimă (16 ani), securitatea, reclamațiile și utilizatorii din alte țări.",
        "Subsolul paginii are linkuri către paginile noi și către ANPC.",
        "Jurnalele de securitate ale autentificării se șterg acum automat după 90 de zile.",
      ],
    },
  },
  {
    version: "0.3.3",
    date: "2026-11-25",
    items: {
      en: ["The site now always uses a light theme (dark text on white), also on devices set to dark mode."],
      ro: ["Site-ul folosește acum mereu tema deschisă (text închis pe alb), și pe dispozitivele setate pe modul întunecat."],
    },
  },
  {
    version: "0.3.2",
    date: "2026-11-25",
    items: {
      en: [
        "The privacy policy and terms now describe the real service: accounts, favorites, price alerts, view history, reviews, retention periods, processors and your rights.",
        "The terms now explain affiliate links, review rules and how to report a review.",
      ],
      ro: [
        "Politica de confidențialitate și termenii descriu acum serviciul real: conturi, favorite, alerte de preț, istoric vizualizări, recenzii, perioade de păstrare, împuterniciți și drepturile tale.",
        "Termenii explică acum linkurile afiliate, regulile pentru recenzii și cum raportezi o recenzie.",
      ],
    },
  },
  {
    version: "0.3.1",
    date: "2026-11-25",
    items: {
      en: [
        "Prices in Romanian now read \"lei\" (for example 2.499,99 lei) instead of \"RON\".",
        "Setting a password now really requires the code sent by email; a wrong code is refused.",
        "Fixed: shops and feeds could not be saved from the admin area when the \"affiliate\" or \"active\" boxes were unchecked.",
        "Unknown addresses show the \"page not found\" page with working scripts.",
      ],
      ro: [
        "Prețurile în română apar acum cu „lei” (de exemplu 2.499,99 lei), nu cu „RON”.",
        "Setarea parolei cere acum cu adevărat codul primit pe email; un cod greșit este refuzat.",
        "Reparat: magazinele și feedurile nu se puteau salva din zona de administrare când bifele „afiliere” sau „activ” erau debifate.",
        "Adresele necunoscute afișează pagina „pagina nu există” cu scripturile funcționale.",
      ],
    },
  },
  {
    version: "0.3.0",
    date: "2026-11-25",
    items: {
      en: [
        "Accounts: sign in with a code sent by email, optional password, account settings, data download and account deletion.",
        "Favorites and viewing history (last 90 days) in your account.",
        "Price alerts by email or notification: set a target price on a product page and we tell you when the total price drops to it.",
        "Shop reviews: write and edit your review (published after moderation) and report reviews.",
        "Admin area for the team (two-step sign-in): shops and feeds, category mapping, duplicate products, review moderation, users and settings.",
      ],
      ro: [
        "Conturi: autentificare cu un cod primit pe email, parolă opțională, setări, descărcarea datelor și ștergerea contului.",
        "Produse favorite și istoricul vizualizărilor (ultimele 90 de zile) în contul tău.",
        "Alerte de preț pe email sau prin notificare: alegi un preț țintă pe pagina produsului și te anunțăm când prețul total ajunge la el.",
        "Recenzii pentru magazine: scrii și modifici recenzia ta (publicată după moderare) și poți raporta recenzii.",
        "Zonă de administrare pentru echipă (autentificare în doi pași): magazine și feeduri, maparea categoriilor, produse duplicate, moderarea recenziilor, utilizatori și setări.",
      ],
    },
  },
  {
    version: "0.2.0",
    date: "2026-11-25",
    items: {
      en: [
        "Search and category pages with filters (price, brand, shop, specifications), sorting and pages.",
        "Product page: offers ordered by total price, lowest price of the last 30 days, price history chart, specifications.",
        "Compare up to 4 products, shop pages with reviews, and the \"How we rank offers\" and affiliate pages.",
      ],
      ro: [
        "Căutare și pagini de categorie cu filtre (preț, marcă, magazin, specificații), ordonare și paginare.",
        "Pagina produsului: oferte ordonate după prețul total, cel mai mic preț din ultimele 30 de zile, grafic de preț, specificații.",
        "Comparație până la 4 produse, pagini de magazin cu recenzii și paginile \"Cum ordonăm ofertele\" și despre afiliere.",
      ],
    },
  },
  {
    version: "0.1.0",
    date: "2026-11-25",
    items: {
      en: ["First DEV version: app skeleton, Romanian and English, installable app."],
      ro: ["Prima versiune DEV: scheletul aplicației, română și engleză, aplicație instalabilă."],
    },
  },
];
