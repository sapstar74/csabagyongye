# Nagy csaták – a történelem 40 nevezetes csatája, i. e. 1274-től 1954-ig.
#
# Csatánként három kérdés: képes (melyik csata?), évszámos és egy
# ténykérdés (győztes, hadvezér, következmény). A képek a Wikimedia
# Commonsról jönnek (szabad licenc), közvetlenül a böngészőbe töltve –
# a repóba nem kerülnek. Minden képnél ott a szerző és a licenc (credit),
# valamint a fájl Commons-oldala (credit_url).

import random
from urllib.parse import quote

_TOPIC = "csaták"
_rng = random.Random(1274)

# kulcs, név (névelő nélkül, nagybetűvel), névelő, év (szám, i. e. negatív),
# évszám-felirat, korszak, kép (fájl, szerző, licenc, utalás a kérdésben) vagy None,
# beírásnál is elfogadott alakok
BATTLES = [
    ("kadesh", "Kádesi csata", "a", -1274, "i. e. 1274 körül", "ókor",
     ("Egypt_Abou_Simbel6.jpg", "a Commons-oldalon jelölt szerző", "CC BY-SA 3.0", "II. Ramszesz domborműve, Abu Szimbel"),
     ["Kádes", "Kadesh"]),
    ("marathon", "Marathóni csata", "a", -490, "i. e. 490", "ókor",
     ("Scene_of_the_Battle_of_Marathon.jpg", "John Steeple Davis", "közkincs", "19. századi illusztráció"),
     ["Marathón", "Maratoni csata", "Marathon"]),
    ("thermopylae", "Thermopülai csata", "a", -480, "i. e. 480", "ókor",
     ("Léonidas_aux_Thermopyles_-_Jacques-Louis_David_-_Musée_du_Louvre_Peintures_INV_3690_;_L_3711.jpg",
      "Jacques-Louis David", "közkincs", "Jacques-Louis David festménye"),
     ["Thermopülai", "Thermopylae", "Thermopüle"]),
    ("gaugamela", "Gaugamélai csata", "a", -331, "i. e. 331", "ókor",
     ("Pietro_da_Cortona_-_Battle_of_Alexander_versus_Darius_-_Google_Art_Project.jpg",
      "Pietro da Cortona", "közkincs", "Pietro da Cortona festménye"),
     ["Gaugaméla", "Gaugamela", "Arbélai csata"]),
    ("cannae", "Cannae-i csata", "a", -216, "i. e. 216", "ókor",
     ("The_Death_of_Paulus_Aemilius_at_the_Battle_of_Cannae_(Yale_University_Art_Gallery_scan).jpg",
      "John Trumbull", "közkincs", "John Trumbull festménye: egy római consul halála"),
     ["Cannae", "Cannaei csata"]),
    ("zama", "Zamai csata", "a", -202, "i. e. 202", "ókor",
     ("Anghiari_Master_-_The_Battle_of_Zama_-_65.2.1_-_Minneapolis_Institute_of_Arts.jpg",
      "Az anghiari csata mestere", "közkincs", "15. századi itáliai táblakép, harci elefántokkal"),
     ["Zama"]),
    ("alesia", "Alesiai csata", "az", -52, "i. e. 52", "ókor",
     ("Alise-Sainte-Reine_-_Contrevallation.jpg", "Benjamin Smith", "CC BY-SA 4.0",
      "rekonstruált római ostromsánc"),
     ["Alesia", "Alesia ostroma"]),
    ("actium", "Actiumi csata", "az", -31, "i. e. 31", "ókor",
     ("Medinaceli_Actium_reliefs_06.jpg", "Mark Landon", "CC BY 4.0", "római dombormű egy hadihajóval"),
     ["Actium", "Aktioni csata"]),
    ("teutoburg", "Teutoburgi erdei csata", "a", 9, "i. sz. 9", "ókor",
     ("Epitaph_des_Marcus_Caelius.JPG", "Agnete", "közkincs",
      "Marcus Caelius centurio sírköve – az ütközetben esett el"),
     ["Teutoburgi csata", "Teutoburgi erdő", "Varus-csata"]),
    ("redcliffs", "Vörös-sziklai csata", "a", 208, "i. sz. 208", "ókor",
     ("Chibi.jpg", "Jie (en.wikipedia)", "CC BY-SA 3.0", "felirat egy kínai folyóparti sziklán"),
     ["Vörös-szikla", "Csibi csata", "Chibi"]),
    ("milvian", "Milvius-hídi csata", "a", 312, "i. sz. 312", "ókor",
     ("Battle_of_the_Milvian_Bridge_by_Giulio_Romano,_1520-24.jpg", "Giulio Romano", "közkincs",
      "Giulio Romano freskója a Vatikánban"),
     ["Milvius-híd", "Milviusi csata", "Pons Milvius"]),
    ("chalons", "Catalaunumi csata", "a", 451, "i. sz. 451", "ókor",
     ("Thuróczy_krónika_-_Attila_király_csatája_a_catalaunumi_síkon.jpg", "Thuróczy-krónika", "közkincs",
      "fametszet a Thuróczy-krónikából"),
     ["Catalaunumi", "Châlons-i csata", "Catalaunumi síkon vívott csata"]),
    ("yarmouk", "Jarmuki csata", "a", 636, "636", "középkor",
     ("Hayton_BNF886_9v.jpg", "ismeretlen katalán miniátor", "közkincs", "középkori kódexillusztráció"),
     ["Jarmuk", "Yarmouk"]),
    ("tours", "Poitiers-i (toursi) csata", "a", 732, "732", "középkor",
     ("Steuben_-_Bataille_de_Poitiers.png", "Charles de Steuben", "közkincs", "Charles de Steuben festménye"),
     ["Poitiers-i csata", "Toursi csata", "Tours", "Poitiers"]),
    ("hastings", "Hastingsi csata", "a", 1066, "1066", "középkor",
     ("Bayeux_Tapestry_scene57_Harold_death.jpg", "Myrabella", "közkincs", "a bayeux-i kárpit részlete"),
     ["Hastings"]),
    ("hattin", "Hattíni csata", "a", 1187, "1187", "középkor",
     ("Saladin_Guy.jpg", "Matthew Paris", "közkincs", "Matthew Paris krónikájának rajza"),
     ["Hattin", "Hattini csata"]),
    ("ainjalut", "Ain Dzsálút-i csata", "az", 1260, "1260", "középkor", None,
     ["Ain Dzsálút", "Ain Jalut", "Ajn Dzsálút"]),
    ("bannockburn", "Bannockburni csata", "a", 1314, "1314", "középkor",
     ("Battle_of_Bannockburn.jpg", "ismeretlen szerző", "közkincs", "középkori skót kódexillusztráció"),
     ["Bannockburn"]),
    ("crecy", "Crécyi csata", "a", 1346, "1346", "középkor",
     ("Battle_of_crecy_froissart.jpg", "Loyset Liédet", "közkincs", "miniatúra Froissart krónikájából"),
     ["Crécy", "Crecy", "Crécy-i csata"]),
    ("constantinople", "Konstantinápoly eleste", "", 1453, "1453", "középkor",
     ("Le_siège_de_Constantinople_(1453)_by_Jean_Le_Tavernier_after_1455.jpg", "Jean Le Tavernier", "közkincs",
      "15. századi francia miniatúra egy ostromról"),
     ["Konstantinápoly ostroma", "Konstantinápoly", "Konstantinápoly bevétele"]),
    ("sekigahara", "Szekigaharai csata", "a", 1600, "1600", "újkor",
     ("Sekigaharascreen.jpg", "Szekigahara Városi Történeti Archívum", "közkincs", "japán festett paraván"),
     ["Szekigahara", "Sekigahara"]),
    ("vienna", "Bécsi csata (Bécs felmentése)", "a", 1683, "1683", "újkor",
     ("Anonym_Entsatz_Wien_1683.jpg", "ismeretlen korabeli festő", "közkincs", "korabeli festmény egy ostromról"),
     ["Bécsi csata", "Bécs felmentése", "Bécs ostroma", "Kahlenbergi csata"]),
    ("poltava", "Poltavai csata", "a", 1709, "1709", "újkor",
     ("Marten's_Poltava.jpg", "Pierre-Denis Martin", "közkincs", "Pierre-Denis Martin festménye"),
     ["Poltava"]),
    ("yorktown", "Yorktowni ostrom", "a", 1781, "1781", "újkor",
     ("Surrender_of_Lord_Cornwallis.jpg", "John Trumbull", "közkincs", "John Trumbull festménye: egy fegyverletétel"),
     ["Yorktown", "Yorktowni csata"]),
    ("trafalgar", "Trafalgari csata", "a", 1805, "1805", "újkor",
     ("The_Battle_of_Trafalgar_by_William_Clarkson_Stanfield.jpg", "Clarkson Frederick Stanfield", "közkincs",
      "tengeri csata 19. századi festményen"),
     ["Trafalgar"]),
    ("austerlitz", "Austerlitzi csata", "az", 1805, "1805", "újkor",
     ("La_bataille_d'Austerlitz._2_decembre_1805_(François_Gérard).jpg", "François Gérard", "közkincs",
      "François Gérard festménye"),
     ["Austerlitz", "Három császár csatája", "Slavkovi csata"]),
    ("waterloo", "Waterlooi csata", "a", 1815, "1815", "újkor",
     ("Battle_of_Waterloo_1815.PNG", "William Sadler", "közkincs", "William Sadler festménye"),
     ["Waterloo"]),
    ("gettysburg", "Gettysburgi csata", "a", 1863, "1863", "újkor",
     ("Thure_de_Thulstrup_-_L._Prang_and_Co._-_Battle_of_Gettysburg_-_Restoration_by_Adam_Cuerden_(cropped).jpg",
      "Thure de Thulstrup / Adam Cuerden", "közkincs", "19. század végi színes nyomat"),
     ["Gettysburg"]),
    ("tsushima", "Csuszimai csata", "a", 1905, "1905", "20. század",
     ("Battle_of_Tsushima,_1905_by_Tōjō_Shōtarō.jpg", "Tódzsó Sótaró", "közkincs", "japán festmény egy zászlóshajó hídjáról"),
     ["Csuszima", "Tsushima", "Tsusimai csata"]),
    ("marne", "Első marne-i csata", "az", 1914, "1914", "20. század",
     ("German_soldiers_Battle_of_Marne_WWI.jpg", "Német hadsereg", "közkincs", "német katonák egy első világháborús ütközetben"),
     ["Marne-i csata", "Marne", "Első marnei csata"]),
    ("gallipoli", "Gallipoli hadjárat", "a", 1915, "1915", "20. század",
     ("Anzac,_the_landing_1915.jpg", "George Washington Lambert", "közkincs", "George Lambert festménye egy partraszállásról"),
     ["Gallipoli", "Gallipoli csata", "Dardanellák", "Dardanellai hadjárat"]),
    ("jutland", "Jütlandi csata", "a", 1916, "1916", "20. század",
     ("Destruction_of_HMS_Queen_Mary.jpg", "ismeretlen szerző (Imperial War Museums)", "közkincs",
      "egy brit csatacirkáló felrobbanása"),
     ["Jütland", "Skagerraki csata", "Skagerrak"]),
    ("verdun", "Verduni csata", "a", 1916, "1916", "20. század",
     ("Soldats-français-attaque.jpg", "Collier and Son", "közkincs", "francia katonák rohama"),
     ["Verdun", "Verdun-i csata"]),
    ("britain", "Angliai csata", "az", 1940, "1940", "20. század",
     ("Spitfire_and_He_111_during_Battle_of_Britain_1940.jpg", "ausztrál fegyveres erők", "közkincs",
      "Spitfire és He 111 légiharca"),
     ["Battle of Britain", "Brit csata", "Anglia légi csatája"]),
    ("alamein", "Második el-alameini csata", "a", 1942, "1942", "20. század",
     ("El_Alamein_1942_-_British_infantry.jpg", "Len Chetwyn", "közkincs", "brit gyalogság a sivatagban"),
     ["El-Alamein", "El Alamein", "El-alameini csata", "Alameini csata"]),
    ("midway", "Midwayi csata", "a", 1942, "1942", "20. század",
     ("USS_Yorktown_(CV-5)_is_hit_by_a_torpedo_on_4_June_1942.jpg", "US Navy", "közkincs",
      "torpedótalálat egy amerikai repülőgép-hordozón"),
     ["Midway", "Midway-i csata"]),
    ("stalingrad", "Sztálingrádi csata", "a", 1942, "1942–1943", "20. század",
     ("Расчет_советской_76,2-мм_пушки_ЗиС-3_ведет_огонь_в_Сталинграде._Ноябрь_1942_г.jpg", "ismeretlen szerző",
      "közkincs", "szovjet ágyú tüzel egy romvárosban, 1942 novemberében"),
     ["Sztálingrád", "Stalingrad", "Sztálingrádi ütközet"]),
    ("kursk", "Kurszki csata", "a", 1943, "1943", "20. század",
     ("Bundesarchiv_Bild_101III-Zschaeckel-206-35,_Schlacht_um_Kursk,_Panzer_VI_(Tiger_I).jpg",
      "Friedrich Zschäckel (Bundesarchiv)", "CC BY-SA 3.0 de", "Tiger harckocsi, 1943 nyara"),
     ["Kurszk", "Kursk", "Kurszki ütközet", "Citadella hadművelet"]),
    ("normandy", "Normandiai partraszállás", "a", 1944, "1944", "20. század",
     ("Into_the_Jaws_of_Death_23-0455M_edit.jpg", "Robert F. Sargent (US Coast Guard)", "közkincs",
      "„A halál torkába” – Robert F. Sargent fotója"),
     ["Normandia", "D-nap", "Overlord", "Overlord hadművelet", "Normandiai invázió"]),
    ("dienbienphu", "Dien Bien Phu-i csata", "a", 1954, "1954", "20. század",
     ("Victory_in_Battle_of_Dien_Bien_Phu.jpg", "Vietnami Néphadsereg", "közkincs",
      "zászlót tűznek ki egy francia erődítményre"),
     ["Dien Bien Phu", "Điện Biên Phủ", "Dienbienphu"]),
]

# Ténykérdések: kulcs → (kérdés, helyes válasz, három rossz válasz, magyarázat)
FACTS = {
    "kadesh": ("A kádesi csatában II. Ramszesz Egyiptoma melyik birodalommal mérkőzött meg?", "A Hettita Birodalommal",
               ["Az Asszír Birodalommal", "A Perzsa Birodalommal", "Babilonnal"],
               "A kádesi csata (i. e. 1274 körül) II. Ramszesz és a hettita II. Muvatallisz serege között dőlt el – "
               "döntetlennel. Később a két birodalom megkötötte a legrégebbi ismert írásos békeszerződést."),
    "marathon": ("Ki vezette az athéniakat a marathóni csatában?", "Miltiadész",
                 ["Themisztoklész", "Periklész", "Leónidasz"],
                 "I. e. 490-ben Miltiadész athéni és plataiai hoplitái legyőzték I. Dareiosz partra szállt perzsa seregét. "
                 "A legenda szerint a győzelem hírét egy futár vitte Athénba – innen a maratoni futás."),
    "thermopylae": ("Melyik spártai király esett el 300 spártaival a thermopülai szorosnál?", "Leónidasz",
                    ["Lükurgosz", "Agészilaosz", "Pauszaniasz"],
                    "I. e. 480-ban Leónidasz kis serege napokig tartotta a szorost Xerxész perzsa hadával szemben, "
                    "míg egy áruló egy hegyi ösvényen a hátukba nem vezette a perzsákat."),
    "gaugamela": ("Kit győzött le Nagy Sándor a gaugamélai csatában?", "III. Dareioszt",
                  ["I. Xerxészt", "II. Küroszt", "I. Dareioszt"],
                  "I. e. 331-ben Nagy Sándor Gaugamélánál döntő győzelmet aratott III. Dareiosz perzsa király felett, "
                  "ezzel az Akhaimenida Birodalom sorsa megpecsételődött."),
    "cannae": ("Melyik hadvezér bekerítő győzelme a cannae-i csata?", "Hannibálé",
               ["Scipio Africanusé", "Julius Caesaré", "Pürrhoszé"],
               "I. e. 216-ban Hannibál a második pun háborúban kettős átkarolással semmisítette meg a számbeli fölényben "
               "lévő római sereget. A csata a hadművészet egyik legtöbbet tanulmányozott példája."),
    "zama": ("Melyik háborút zárta le a zamai csata?", "A második pun háborút",
             ["Az első pun háborút", "A harmadik pun háborút", "A gall háborút"],
             "I. e. 202-ben Scipio Africanus Zamánál legyőzte Hannibált, Karthágó pedig békét kért – "
             "ezzel ért véget a második pun háború."),
    "alesia": ("Kit kényszerített megadásra Julius Caesar Alesiánál?", "Vercingetorixet",
               ["Arminiust", "Boudicát", "Ariovistust"],
               "I. e. 52-ben Caesar kettős sáncgyűrűvel zárta körül Alesiát, visszaverte a felmentő gall sereget, "
               "és Vercingetorix megadta magát. Gallia végleg római uralom alá került."),
    "actium": ("Kik szenvedtek vereséget az actiumi tengeri csatában?", "Marcus Antonius és Kleopátra",
               ["Octavianus és Agrippa", "Pompeius és Crassus", "Brutus és Cassius"],
               "I. e. 31-ben Octavianus flottája Agrippa vezetésével legyőzte Antonius és Kleopátra hajóhadát. "
               "Octavianus lett Róma egyeduralkodója – a későbbi Augustus császár."),
    "teutoburg": ("Melyik germán vezér semmisített meg három római légiót a Teutoburgi-erdőben?", "Arminius",
                  ["Vercingetorix", "Alarik", "Odoaker"],
                  "I. sz. 9-ben Arminius csapdába csalta Publius Quinctilius Varus három légióját. "
                  "A vereség után Róma lemondott a Rajnától keletre eső területek meghódításáról."),
    "redcliffs": ("Kit állított meg a vörös-sziklai csatában Szun Csüan és Liu Pej szövetsége?", "Cao Caót",
                  ["Csin Si Huang-tit", "Dzsingisz kánt", "Kublaj kánt"],
                  "208-ban, a Jangce mentén vívott ütközetben a déli szövetségesek tűzhajókkal verték meg Cao Cao "
                  "flottáját – ez vezetett a Három királyság korához."),
    "milvian": ("Kit győzött le Constantinus a Milvius-hídi csatában?", "Maxentiust",
                ["Liciniust", "Diocletianust", "Galeriust"],
                "312-ben Constantinus Róma kapujában legyőzte riválisát, Maxentiust. A hagyomány szerint előtte "
                "látomásában a keresztet látta „E jelben győzni fogsz” felirattal."),
    "chalons": ("Kinek a seregét állította meg Aëtius a catalaunumi csatában?", "Attiláét",
                ["Alariké", "Geiseriché", "Odoakeré"],
                "451-ben Flavius Aëtius római és vizigót szövetségesei Galliában feltartóztatták Attila hun seregét, "
                "amely ezután visszavonult."),
    "yarmouk": ("Ki vesztette el Szíriát a jarmuki csata után?", "A Bizánci Birodalom",
                ["A Szászánida Perzsa Birodalom", "Az Omajjád Kalifátus", "A Nyugatrómai Birodalom"],
                "636-ban a Rasidun kalifátus serege Khálid ibn al-Valíd vezetésével legyőzte a bizánciakat; "
                "Szíria és Palesztina az arabok kezére került."),
    "tours": ("Ki állította meg az omajjád arab sereg előrenyomulását a Poitiers-i (toursi) csatában?", "Martell Károly",
              ["Nagy Károly", "Kis Pippin", "I. Klodvig"],
              "732-ben a frank majordomus, Martell Károly Tours és Poitiers között legyőzte Abd ar-Rahmán "
              "al-Gháfiki seregét, megállítva az arab terjeszkedést Nyugat-Európában."),
    "hastings": ("Ki győzött a hastingsi csatában?", "Hódító Vilmos",
                 ["II. Harold", "Oroszlánszívű Richárd", "Nagy Alfréd"],
                 "1066-ban Vilmos normandiai herceg legyőzte II. Harold angol királyt, aki elesett. "
                 "Vilmos Anglia királya lett – a csatát a bayeux-i kárpit örökítette meg."),
    "hattin": ("Melyik szultán győzött a hattíni csatában a keresztes Jeruzsálemi Királyság felett?", "Szaladin",
               ["Bajbarsz", "II. Mehmed", "Nagy Szulejmán"],
               "1187-ben Szaladin megsemmisítette Guy de Lusignan seregét, és még abban az évben bevette Jeruzsálemet. "
               "Erre válaszul indult a harmadik keresztes hadjárat."),
    "ainjalut": ("Kik állították meg a mongol terjeszkedést az Ain Dzsálút-i csatában?", "Az egyiptomi mamlúkok",
                 ["A bizánciak", "A szeldzsuk törökök", "A keresztes lovagok"],
                 "1260-ban Kutuz szultán és Bajbarsz mamlúk serege Palesztinában legyőzte Kitbuka mongol seregét – "
                 "ez volt a mongolok első jelentős veresége a Közel-Keleten."),
    "bannockburn": ("Melyik skót király győzött II. Edward angol serege felett Bannockburnnél?", "I. Róbert (Robert the Bruce)",
                    ["William Wallace", "Stuart Mária", "I. Jakab"],
                    "1314-ben Robert the Bruce skótjai súlyos vereséget mértek II. Edward jóval nagyobb seregére – "
                    "a skót függetlenségi háborúk kulcsfontosságú győzelme."),
    "crecy": ("Melyik fegyvernem döntötte el a crécyi csatát az angolok javára?", "A hosszúíjászok",
              ["A páncélos lovagok", "A svájci pikások", "A tüzérség"],
              "1346-ban, a százéves háborúban III. Edward angol hosszúíjászai tizedelték meg VI. Fülöp francia "
              "lovagságát."),
    "constantinople": ("Melyik oszmán szultán foglalta el Konstantinápolyt 1453-ban?", "II. Mehmed",
                       ["I. Szulejmán", "I. Bajazid", "I. Szelim"],
                       "1453. május 29-én II. (Hódító) Mehmed serege bevette a várost; az utolsó bizánci császár, "
                       "XI. Konstantin elesett. Ezzel véget ért a Bizánci Birodalom."),
    "sekigahara": ("Ki győzött a szekigaharai csatában, megalapozva több mint 250 éves sógunátusát?", "Tokugava Iejaszu",
                   ["Oda Nobunaga", "Tojotomi Hidejosi", "Isida Micunari"],
                   "1600-ban Tokugava Iejaszu keleti serege legyőzte Isida Micunari nyugati szövetségét. "
                   "1603-ban sógun lett, a Tokugava-sógunátus 1868-ig állt fenn."),
    "vienna": ("Melyik lengyel király vezette a felmentő sereget Bécsnél 1683-ban?", "III. (Sobieski) János",
               ["Báthory István", "II. Ágost", "III. Zsigmond"],
               "1683. szeptember 12-én Sobieski János egyesített keresztény serege a Kahlenbergről lerohanva "
               "legyőzte Kara Musztafa nagyvezír oszmán hadát – ez indította el a török kiűzését Magyarországról."),
    "poltava": ("Kit győzött le I. (Nagy) Péter cár a poltavai csatában?", "XII. Károly svéd királyt",
                ["II. Frigyes porosz királyt", "XIV. Lajos francia királyt", "II. Rákóczi Ferencet"],
                "1709-ben, a nagy északi háborúban Nagy Péter serege szétverte XII. Károly svéd hadát. "
                "Svédország nagyhatalmi kora véget ért, Oroszország felemelkedett."),
    "yorktown": ("Melyik brit tábornok adta meg magát Yorktownnál?", "Charles Cornwallis",
                 ["John Burgoyne", "William Howe", "Arthur Wellesley"],
                 "1781-ben Washington amerikai és Rochambeau francia csapatai körülzárták Yorktownt, a francia flotta "
                 "pedig elvágta az utánpótlást. Cornwallis kapitulációja lényegében eldöntötte a függetlenségi háborút."),
    "trafalgar": ("Melyik brit admirális esett el győztesen a trafalgari csatában?", "Horatio Nelson",
                  ["Francis Drake", "Cuthbert Collingwood", "John Jellicoe"],
                  "1805-ben Nelson flottája Spanyolország partjainál legyőzte a francia–spanyol egyesített hajóhadat; "
                  "Nelsont egy mesterlövész golyója ölte meg. Brit tengeri fölény egy évszázadra."),
    "austerlitz": ("Miért nevezik az austerlitzi csatát a „három császár csatájának”?",
                   "Napóleon, I. Ferenc és I. Sándor seregei vívták",
                   ["Három császár koronázása előzte meg", "Három császár esett el benne",
                    "Három császár békét kötött a csatatéren"],
                   "1805. december 2-án Napóleon legyőzte a szövetséges orosz–osztrák sereget, amelyben I. Sándor cár és "
                   "I. Ferenc osztrák császár is jelen volt – Napóleon egyik legnagyobb győzelme."),
    "waterloo": ("Kik győzték le Napóleont Waterloonál?", "Wellington és Blücher",
                 ["Nelson és Wellington", "Kutuzov és Blücher", "Radetzky és Schwarzenberg"],
                 "1815. június 18-án Wellington brit–szövetséges és Blücher porosz serege döntő vereséget mért "
                 "Napóleonra. A császárt Szent Ilona szigetére száműzték."),
    "gettysburg": ("Melyik háború fordulópontja volt a gettysburgi csata?", "Az amerikai polgárháborúé",
                   ["Az amerikai függetlenségi háborúé", "Az amerikai–mexikói háborúé", "Az 1812-es brit–amerikai háborúé"],
                   "1863 júliusában Meade uniós serege visszaverte Robert E. Lee déli hadát. Lincoln itt mondta el "
                   "híres gettysburgi beszédét."),
    "tsushima": ("Melyik ország flottáját semmisítette meg Japán a csuszimai csatában?", "Oroszországét",
                 ["Kínáét", "Nagy-Britanniáét", "Az Egyesült Államokét"],
                 "1905-ben Togó Heihacsiró admirális japán flottája szinte teljesen megsemmisítette a Balti-tengerről "
                 "odahajózott orosz flottát – ez döntötte el az orosz–japán háborút."),
    "marne": ("Mit hiúsított meg az 1914-es első marne-i csata?", "A német Schlieffen-tervet és Párizs elfoglalását",
              ["Az antant gallipoli partraszállását", "A brit tengeri blokádot", "Az orosz offenzívát Kelet-Poroszországban"],
              "1914 szeptemberében a francia és brit csapatok Párizs előtt megállították a német előrenyomulást "
              "(a legenda szerint párizsi taxik is vittek katonákat a frontra). Kezdetét vette az állóháború."),
    "gallipoli": ("Ki tűnt fel oszmán parancsnokként a gallipoli hadjáratban, a későbbi török államalapító?", "Musztafa Kemal",
                  ["Enver pasa", "Talat pasa", "İsmet İnönü"],
                  "1915–16-ban az antant (brit, ausztrál–új-zélandi ANZAC és francia) csapatai sikertelenül próbálták "
                  "elfoglalni a Dardanellákat. Musztafa Kemal – a későbbi Atatürk – itt szerzett hírnevet."),
    "jutland": ("Milyen rekordot tart a jütlandi csata?", "Az első világháború legnagyobb tengeri csatája",
                ["Az első tengeralattjáró-támadás", "Az első repülőgép-hordozós ütközet", "A leghosszabb tengeri ostrom"],
                "1916 májusában a brit Grand Fleet (Jellicoe, Beatty) és a német Nyílttengeri Flotta (Scheer, Hipper) "
                "csapott össze. A britek több hajót vesztettek, de a német flotta többé nem merte vállalni a nyílt csatát."),
    "verdun": ("Melyik francia tábornok szervezte meg 1916-ban Verdun védelmét?", "Philippe Pétain",
               ["Ferdinand Foch", "Joseph Joffre", "Joseph Gallieni"],
               "Az 1916-os verduni csata 300 napig tartott, mindkét oldalon több százezer áldozattal. "
               "A német támadást Falkenhayn indította, a francia védelmet Pétain tábornok szervezte meg – "
               "a „Nem jutnak át!” jelszót utódjához, Nivelle-hez kötik."),
    "britain": ("Kik csaptak össze az 1940-es angliai csatában?", "A brit RAF és a német Luftwaffe",
                ["A brit és a német flotta", "Brit és német páncélosok", "Az amerikai és a japán légierő"],
                "1940 nyarán és őszén a Luftwaffe megpróbálta kivívni a légi fölényt egy angliai partraszálláshoz. "
                "A RAF győzelme után Hitler elhalasztotta az inváziót. Churchill szerint soha ennyien nem köszönhettek "
                "ilyen sokat ilyen keveseknek."),
    "alamein": ("Ki volt a brit 8. hadsereg parancsnoka a második el-alameini csatában?", "Bernard Montgomery",
                ["Harold Alexander", "Archibald Wavell", "George Patton"],
                "1942 októberében–novemberében Montgomery legyőzte Erwin Rommel német–olasz seregét Egyiptomban – "
                "ez volt az észak-afrikai hadszíntér fordulópontja."),
    "midway": ("Hány japán repülőgép-hordozó süllyedt el a midwayi csatában?", "Négy",
               ["Kettő", "Hat", "Egy"],
               "1942 júniusában az amerikai haditengerészet (Nimitz, Spruance) a japán rejtjelek megfejtésére építve "
               "négy japán anyahajót süllyesztett el – fordulópont a csendes-óceáni háborúban."),
    "stalingrad": ("Melyik német hadsereg kapitulált Sztálingrádnál 1943 februárjában?", "Paulus 6. hadserege",
                   ["Rommel Afrika Korpsa", "Guderian 2. páncéloshadserege", "Manstein 11. hadserege"],
                   "A szovjet csapatok 1942 novemberében bekerítették a várost ostromló német erőket; "
                   "Friedrich Paulus 1943. február 2-án tette le a fegyvert. A második világháború egyik fordulópontja."),
    "kursk": ("Melyik német hadművelet indította el a kurszki csatát 1943-ban?", "A Citadella hadművelet",
              ["A Barbarossa-terv", "A Tengeri oroszlán hadművelet", "Az Overlord hadművelet"],
              "1943 júliusában a Citadella hadművelet a kurszki kiszögellés bekerítését célozta. A szovjet védelem "
              "kitartott; Prohorovkánál zajlott a történelem egyik legnagyobb harckocsiütközete."),
    "normandy": ("Mi volt a normandiai partraszállás fedőneve?", "Overlord hadművelet",
                 ["Barbarossa hadművelet", "Fáklya hadművelet", "Market Garden hadművelet"],
                 "1944. június 6-án, a D-napon a szövetséges csapatok Eisenhower főparancsnoksága alatt öt "
                 "partszakaszon szálltak partra – megnyílt a nyugati front."),
    "dienbienphu": ("Melyik háborút döntötte el a Dien Bien Phu-i csata 1954-ben?", "Az első indokínai háborút",
                    ["A koreai háborút", "A vietnami háborút", "Az algériai háborút"],
                    "1954-ben Võ Nguyên Giáp tábornok Viet Minh csapatai bekerítették és megadásra kényszerítették a "
                    "francia erődrendszert. Franciaország kivonult Indokínából, Vietnamot kettéosztották."),
}


# Ezek a nevek a mondat közepén is nagybetűsek maradnak (tulajdonnévi tag).
_KEEP_CAPITAL = ("Konstantinápoly", "Ain", "Dien", "Milvius")


def _with_article(name, article):
    """„a kádesi csata” – névelővel, a mondat közepére illő kezdőbetűvel."""
    low = name if name.startswith(_KEEP_CAPITAL) else name[0].lower() + name[1:]
    return f"{article} {low}".strip()


def _fmt_year(y, label):
    if y < 0:
        return f"i. e. {-y}"
    return f"i. sz. {y}" if label.startswith("i. sz.") else str(y)


def _year_options(b):
    key, name, art, year, label = b[0], b[1], b[2], b[3], b[4]
    if "–" in label:  # Sztálingrád: 1942–1943
        opts = ["1942–1943", "1941–1942", "1943–1944", "1940–1941"]
        _rng.shuffle(opts)
        return opts, opts.index(label)
    if year < 0:
        step = [30, 60, 100, 150] if -year > 300 else [20, 40, 70, 100]
    elif year < 1000:
        step = [25, 50, 80, 120]
    elif year < 1900:
        step = [12, 25, 40, 60]
    else:
        step = [2, 3, 4, 6]
    wrong = set()
    while len(wrong) < 3:
        d = _rng.choice(step) * _rng.choice([-1, 1])
        y = year + d
        if year < 0 < y or y == 0 or (year > 0 and y <= 0):
            y = year - d
        cand = _fmt_year(y, label)
        if label.startswith("i. e.") and "körül" in label:
            cand += " körül"
        if cand != label:
            wrong.add(cand)
    opts = [label] + sorted(wrong)
    _rng.shuffle(opts)
    return opts, opts.index(label)


def _img_q(b):
    key, name, art, year, label, era, img, accept = b
    file, author, lic, hint = img
    same = [x[1] for x in BATTLES if x[5] == era and x[0] != key]
    opts = [name] + _rng.sample(same, 3)
    _rng.shuffle(opts)
    return {
        "question": f"Melyik csatához kapcsolódik ez a kép? ({hint})",
        "options": opts,
        "correct": opts.index(name),
        "explanation": f"{name} ({label}). " + FACTS[key][3],
        "topic": _TOPIC,
        "image_url": "https://commons.wikimedia.org/wiki/Special:FilePath/" + quote(file) + "?width=900",
        "credit": f"Kép: {author} · {lic} · Wikimedia Commons",
        "credit_url": "https://commons.wikimedia.org/wiki/File:" + quote(file),
        "accept": accept,
    }


def _year_q(b):
    key, name, art, year, label = b[:5]
    opts, c = _year_options(b)
    subject = _with_article(name, art)
    verb = "történt" if key == "constantinople" else "zajlott"
    return {
        "question": f"Mikor {verb} {subject}?",
        "options": opts,
        "correct": c,
        "explanation": f"{name}: {label}. " + FACTS[key][3],
        "topic": _TOPIC,
    }


def _fact_q(b):
    key = b[0]
    q, right, wrong, expl = FACTS[key]
    opts = [right] + list(wrong)
    _rng.shuffle(opts)
    return {"question": q, "options": opts, "correct": opts.index(right), "explanation": expl, "topic": _TOPIC}


def _build():
    out = []
    for b in BATTLES:
        if b[6]:
            out.append(_img_q(b))
        out.append(_year_q(b))
        out.append(_fact_q(b))
    return out


CSATAK_QUESTIONS = _build()
