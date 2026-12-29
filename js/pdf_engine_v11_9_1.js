// Shared Subject Shortener
    window.shortenSubject = function (n, limit = 20) {
        if (!n || n === '-') return n;
        
        // Extract trailing number if exists (e.g., "9" in "Matematik 9")
        let grade = "";
        const gradeMatch = n.match(/\s+(\d+)$/);
        if (gradeMatch) {
            grade = " " + gradeMatch[1];
            n = n.replace(/\s+(\d+)$/, '').trim();
        }

        // Robust Turkish normalization helper
        const robustClean = (str) => {
            if (!str) return "";
            let s = str.normalize("NFD");
            s = s.replace(/İ/g, 'i').replace(/ı/g, 'i').replace(/I/g, 'i')
                 .replace(/[âÂ]/g, 'a').replace(/[êÊ]/g, 'e').replace(/[îÎ]/g, 'i').replace(/[ôÔ]/g, 'o').replace(/[ûÛ]/g, 'u')
                 .replace(/ğ/g, 'g').replace(/Ğ/g, 'g').replace(/ş/g, 's').replace(/Ş/g, 's')
                 .replace(/ç/g, 'c').replace(/Ç/g, 'c').replace(/ö/g, 'o').replace(/Ö/g, 'o')
                 .replace(/ü/g, 'u').replace(/Ü/g, 'u');
            s = s.toLowerCase();
            s = s.replace(/[\u0300-\u036f]/g, ""); // strip combining marks
            s = s.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
            return s;
        };

        const cleanN = robustClean(n);

        // Predefined overrides
        const exacts = {
            "Türk Dili ve Edebiyatı": "TDE",
            "Din Kültürü ve Ahlak Bilgisi": "DKAB",
            "Din Kültürü": "Din",
            "Beden Eğitimi ve Spor": "BES",
            "Beden Eğitimi": "Bed.",
            "Görsel Sanatlar": "Görsel",
            "T.C. İnkılap Tarihi ve Atatürkçülük": "İNK.",
            "Tarih ve Atatürkçülük": "İNK.",
            "İnkılap Tarihi": "İNK.",
            "Sağlık Bilgisi ve Trafik Kültürü": "SB.",
            "Bilişim Teknolojileri": "Bilişim",
            "Temel Dini Bilgiler": "TDB",
            "Peygamberimizin Hayatı": "Siyer",
            "Kur'an-ı Kerim": "Kur'an",
            "Matematik": "Mat.",
            "İngilizce": "ENG",
            "English": "ENG",
            "Almanca": "DEU",
            "Deutsch": "DEU",
            "Fransızca": "FRA",
            "Français": "FRA",
            "Fizik": "Fiz.",
            "Kimya": "Kim.",
            "Biyoloji": "Biyo.",
            "Tarih": "Tar.",
            "Coğrafya": "Coğ.",
            "Felsefe": "Fel.",
            "Astronomi ve Uzay Bilimleri": "Ast.",
            "Demokrasi ve İnsan Hakları": "Dem.",
            "Sosyal Etkinlik": "Sos.Etk.",
            "Müzik": "Müzik",
            "Seçmeli": "S.",
            "Uygulamalı": "Uyg.",
            "Proje Tasarımı": "Proje"
        };

        // Predefined high-priority rules based on robust cleaned string
        let foundAbbr = null;

        if (cleanN.includes("din kulturu") || (cleanN.includes("din") && (cleanN.includes("ahlak") || cleanN.includes("kultur") || cleanN.includes("ab")))) {
            foundAbbr = "DKAB";
        } else if (cleanN.includes("turk dili") || (cleanN.includes("turkce") && cleanN.includes("edebiyat"))) {
            foundAbbr = "TDE";
        } else if (cleanN.includes("beden") && cleanN.includes("spor")) {
            foundAbbr = "BES";
        } else if (cleanN.includes("beden egitimi") || (cleanN.includes("beden") && cleanN.includes("egitim"))) {
            foundAbbr = "Bed.";
        } else if (cleanN.includes("inkilap")) {
            foundAbbr = "İNK.";
        } else if (cleanN.includes("temel dini")) {
            foundAbbr = "TDB";
        } else if (cleanN.includes("peygamber") || cleanN.includes("siyer")) {
            foundAbbr = "Siyer";
        } else if (cleanN.includes("kuran")) {
            foundAbbr = "Kur'an";
        } else if (cleanN.includes("gorsel sanat")) {
            foundAbbr = "Görsel";
        } else if (cleanN.includes("bilisim")) {
            foundAbbr = "Bilişim";
        } else if (cleanN.includes("proje tasarim") || cleanN.includes("proje hazirlama")) {
            foundAbbr = "Proje";
        } else if (cleanN.includes("saglik bilgisi") || cleanN.includes("trafik")) {
            foundAbbr = "SB.";
        } else if (cleanN.includes("sosyal etkinlik")) {
            foundAbbr = "Sos.Etk.";
        } else if (cleanN.includes("demokrasi")) {
            foundAbbr = "Dem.";
        } else if (cleanN.includes("astronomi")) {
            foundAbbr = "Ast.";
        }

        // Fallback exact override search using cleaned versions
        if (!foundAbbr) {
            // First pass: exact matches
            for (let k in exacts) {
                const cleanK = robustClean(k);
                if (cleanN === cleanK) {
                    foundAbbr = exacts[k];
                    break;
                }
            }
        }
        if (!foundAbbr) {
            // Second pass: multi-word key matching (so we don't accidentally match "Kimya" in "Kimya Teknolojisi")
            for (let k in exacts) {
                const cleanK = robustClean(k);
                if (cleanK.includes(" ")) { // Only multi-word keys can match via substring
                    if (cleanN.includes(cleanK)) {
                        foundAbbr = exacts[k];
                        break;
                    }
                }
            }
        }

        // Apply general replacements with robust regular expressions to solve case-insensitivity on Turkish letters
        let res = foundAbbr;
        if (!res) {
            res = n;
            const repPairs = [
                { pat: /Matematik|matematik|MATEMATİK/g, rep: 'Mat.' },
                { pat: /Edebiyat|edebiyat|EDEBİYAT/g, rep: 'Edb.' },
                { pat: /İngilizce|ingilizce|İNGİLİZCE/g, rep: 'ENG' },
                { pat: /Fizik|fizik|FİZİK/g, rep: 'Fiz.' },
                { pat: /Kimya|kimya|KİMYA/g, rep: 'Kim.' },
                { pat: /Biyoloji|biyoloji|BİYOLOJİ/g, rep: 'Biyo.' },
                { pat: /Tarih|tarih|TARİH/g, rep: 'Tar.' },
                { pat: /Coğrafya|cografya|coğrafya|COĞRAFYA/g, rep: 'Coğ.' },
                { pat: /Felsefe|felsefe|FELSEFE/g, rep: 'Fel.' },
                { pat: /Din Kültürü|din kültürü|DİN KÜLTÜRÜ/gi, rep: 'Din' },
                { pat: /Almanca|almanca|ALMANCA/g, rep: 'DEU' },
                { pat: /Görsel Sanatlar|görsel sanatlar|GÖRSEL SANATLAR/g, rep: 'Grs.' },
                { pat: /Müzik|müzik|MÜZİK/g, rep: 'Müz.' },
                { pat: /Beden Eğitimi|beden eğitimi|BEDEN EĞİTİMİ/g, rep: 'Bed.' },
                { pat: /Bilişim|bilişim|BİLİŞİM/g, rep: 'Biliş.' },
                { pat: /Seçmeli|seçmeli|SEÇMELİ/g, rep: 'S.' },
                { pat: /Fransızca|fransızca|FRANSIZCA/g, rep: 'FRA' }
            ];
            for (let i = 0; i < repPairs.length; i++) {
                res = res.replace(repPairs[i].pat, repPairs[i].rep);
            }
        }

        // Final length check and aggressive Turkish-safe initials abbreviation if still too long
        if ((res + grade).length > limit) {
            if (cleanN.includes("english") || cleanN.includes("ingilizce")) {
                res = "ENG";
            } else if (cleanN.includes("deutsch") || cleanN.includes("almanca")) {
                res = "DEU";
            } else if (cleanN.includes("francais") || cleanN.includes("fransizca")) {
                res = "FRA";
            } else {
                const normalizedRes = res.normalize("NFC");
                const words = normalizedRes.split(/[\s\-]/).filter(w => {
                    const cleanW = robustClean(w);
                    return cleanW.length > 0 && !['ve', 'ile', 'veya', 'de', 'da'].includes(cleanW);
                });
                if (words.length >= 2) {
                    res = words.map(w => {
                        const firstChar = w.charAt(0);
                        if (firstChar === 'i' || firstChar === 'ı') return 'İ';
                        return firstChar.toUpperCase();
                    }).join('');
                } else {
                    res = res.substring(0, limit - grade.length - 1).trim() + '.';
                }
            }
        }

        return res + grade;
    };

// PDF Başlık Render - ui.js ile ortak (dashboard + ogretmen)
window.renderStudentPDFHeader = async function (pdfDoc, page, info, options = {}) {
    try {
        const { PDFLib, DataManager } = window;
        const { rgb, degrees } = PDFLib;
        let { mainFont, nameFont, schoolFont } = options;
        const { width, height } = page.getSize();
        const sf = options.sf || 1;

    const getCustomFont = () => mainFont;
    const reflectsStandard = (f) => {
        if (!f) return true;
        const n = (f.name || (typeof f.getName === 'function' ? f.getName() : '') || '').toLowerCase();
        return n.includes('helvetica') || n.includes('times') || n.includes('courier') || n.includes('symbol') || n.includes('zapf');
    };
    const cleanTurkishChars = (text, fnt) => {
        if (!text) return '';
        const useFnt = fnt || mainFont;
        const isStandard = reflectsStandard(useFnt);
        
        // List of fonts we know for sure support TR characters in their Windows versions
        const safeFonts = ["arial", "calibri", "tahoma", "segoe", "times", "verdana", "georgia", "trebuchet", "comic", "impact", "cambria", "consolas"];
        const fNameLow = (useFnt.name || (typeof useFnt.getName === 'function' ? useFnt.getName() : '') || '').toLowerCase();
        const isSafe = safeFonts.some(sf => fNameLow.includes(sf));

        let supportsTR = isSafe;
        if (useFnt && !isStandard && !isSafe) {
            try {
                const wTR1 = useFnt.widthOfTextAtSize('Ğ', 10);
                const wTR2 = useFnt.widthOfTextAtSize('Ş', 10);
                const wQ = useFnt.widthOfTextAtSize('?', 10);
                
                // If widths are identical to '?' or 0, or if Ğ and Ş have identical widths (common in fallback glyphs)
                if (wTR1 > 0 && wTR2 > 0 && Math.abs(wTR1 - wQ) > 0.001 && Math.abs(wTR1 - wTR2) > 0.001) {
                    supportsTR = true;
                }
            } catch (e) {
                supportsTR = false;
            }
        }

        if (supportsTR) return text;
        
        return text
            .replace(/İ/g, 'I').replace(/ı/g, 'i')
            .replace(/Ğ/g, 'G').replace(/ğ/g, 'g')
            .replace(/Ş/g, 'S').replace(/ş/g, 's')
            .replace(/Ç/g, 'C').replace(/ç/g, 'c')
            .replace(/Ö/g, 'O').replace(/ö/g, 'o')
            .replace(/Ü/g, 'U').replace(/ü/g, 'u');
    };

    const drawCenterText = (str, cx, cy, cw, ch, sz, fnt) => {
        const s_sz = sz * sf;
        if (!str) return;
        const cl = cleanTurkishChars(str, fnt).toString();
        let tw;
        try {
            tw = fnt ? fnt.widthOfTextAtSize(cl, s_sz) : cl.length * (s_sz * 0.6);
        } catch (e) {
            console.warn("tw calculation error:", e);
            tw = cl.length * (s_sz * 0.6);
        }
        const tx = cx + Math.max(0, (cw - tw) / 2);
        const ty = cy + (ch / 2) - (s_sz * 0.35);
        try {
            page.drawText(cl, { x: tx, y: ty, size: s_sz, font: fnt || undefined, color: rgb(0, 0, 0) });
        } catch (e) {
            console.warn("drawText center error, fallback to ASCII:", e);
            const ascii = cl.replace(/[^\x00-\x7F]/g, '?');
            try {
                page.drawText(ascii, { x: tx, y: ty, size: s_sz, color: rgb(0, 0, 0) });
            } catch (e2) {
                console.error("Critical drawing failure:", e2);
            }
        }
    };

    const drawLeftText = (str, cx, cy, cw, ch, sz, fnt) => {
        const s_sz = sz * sf;
        if (!str) return;
        const cl = cleanTurkishChars(str, fnt).toString();
        const tx = cx + (5 * sf);
        const ty = cy + (ch / 2) - (s_sz * 0.35);
        try {
            page.drawText(cl, { x: tx, y: ty, size: s_sz, font: fnt || undefined, color: rgb(0, 0, 0) });
        } catch (e) {
            const ascii = cl.replace(/[^\x00-\x7F]/g, '?');
            try {
                page.drawText(ascii, { x: tx, y: ty, size: s_sz, color: rgb(0, 0, 0) });
            } catch (e2) {}
        }
    };

    const drawRightText = (str, cx, cy, cw, ch, sz, fnt) => {
        const s_sz = sz * sf;
        if (!str) return;
        const cl = cleanTurkishChars(str, fnt).toString();
        let tw;
        try {
            tw = fnt ? fnt.widthOfTextAtSize(cl, s_sz) : cl.length * (s_sz * 0.6);
        } catch (e) {
            tw = cl.length * (s_sz * 0.6);
        }
        const tx = cx + cw - tw - (5 * sf);
        const ty = cy + (ch / 2) - (s_sz * 0.35);
        try {
            page.drawText(cl, { x: tx, y: ty, size: s_sz, font: fnt || undefined, color: rgb(0, 0, 0) });
        } catch (e) {
            console.warn("drawText right error, fallback to ASCII:", e);
            const ascii = cl.replace(/[^\x00-\x7F]/g, '?');
            try {
                page.drawText(ascii, { x: tx, y: ty, size: s_sz, color: rgb(0, 0, 0) });
            } catch (e2) {}
        }
    };

    const getFitSize = (txt, mw, bs, fnt) => {
        try {
            let sz = bs;
            const useFont = fnt || mainFont;
            const cl = cleanTurkishChars(txt, useFont);
            const calcTw = (s) => {
                try {
                    return useFont ? useFont.widthOfTextAtSize(cl, s * sf) : cl.length * (s * sf * 0.6);
                } catch (e) {
                    return cl.length * (s * sf * 0.6);
                }
            };
            let tw = calcTw(sz);
            while (tw > mw && sz > 4) {
                sz -= 0.5;
                tw = calcTw(sz);
            }
            return sz;
        } catch (e) {
            console.warn("getFitSize hatası, varsayılan boyut dönülüyor:", e);
            return bs;
        }
    };

    const school = options.school || (window.DataManager ? window.DataManager.getSchoolSettings() : {});
    const sess = options.session || window.currentRenderedSession || {};
    const subjectName = info?.subject || '';
    const metadata = options.metadata || (DataManager.getSanitizedSubjectMetadata ? DataManager.getSanitizedSubjectMetadata(sess, subjectName) : (sess.subjectMetadata?.[subjectName] || {})) || {};
    
    // Auto Theme & Font Selection Logic
    const subHash = subjectName.split('').reduce((a, c) => a + c.charCodeAt(0), 0) || 1;
    // Expanded list of Windows-standard TTF fonts found in your folder
    const fontsListTurkish = [
        "321impact",
        "Aaaiight FatTR",
        "Abaddon",
        "Abbey M1",
        "Aberatn",
        "ACaslonPro Bold",
        "ACaslonPro BoldItalic",
        "ACaslonPro Italic",
        "Ac+d Label",
        "Achafita",
        "Achaflft",
        "Achafont",
        "Achafout",
        "Achafsex",
        "Acmesai",
        "Actionsh",
        "AdineKirnberg Script",
        "Aerosol",
        "Android Nation",
        "Antsypan",
        "Arial",
        "Arial Bold",
        "Arial Bold Italic",
        "Arial Italic",
        "BadaBoomBB",
        "Bauerg",
        "Beast Wars",
        "Bloodrac",
        "BottleRocket BB",
        "Brooklyn",
        "Calibri",
        "Calibri Bold",
        "Calibri Bold Italic",
        "Calibri Italic",
        "Calibri Light",
        "Calibri Light Italic",
        "Carnivalee Freakshow",
        "Carolingia",
        "CF One Two Trees",
        "Chinacat",
        "Citizen Dick",
        "Comic Geek",
        "Edo SZ",
        "Edwardian Script ITC",
        "Embossed Black Normal",
        "Embossed Black Wide",
        "Embossed Germanica",
        "Emporium",
        "Engravers MT",
        "Franklin Gothic Book",
        "Franklin Gothic Book Italic",
        "FreeStyle Script",
        "GastadaBd",
        "Gigi",
        "I Want My TR!",
        "I Want My TTR!",
        "Kunstler Script",
        "Laffayette",
        "League Gothic",
        "Matter Offact",
        "Men of Science",
        "Monotype Corsiva",
        "Orange Fizz",
        "Pandora Limiter",
        "Ravie",
        "SF Slapstick Comic Shaded",
        "Shark Crash",
        "Shoguns Clan",
        "Snap ITC",
        "Arial Black",
        "Tahoma",
        "Times New Roman",
        "Times New Roman Bold",
        "Times New Roman Bold Italic",
        "Times New Roman Italic",
        "Verdana",
        "Verdana Bold",
        "Verdana Bold Italic",
        "Verdana Italic",
        "VTC Super Market"
    ];

    // Helper to find the best filename match for a font name
    const getTtfFileName = (fName) => {
        const base = fName.toLowerCase();
        const simple = base.replace(/\s+/g, '');
        
        const specials = {
            "citizendick": "(MyA)Citizen Dick.ttf",
            "edosz": "(MyA)Edo SZ.ttf",
            "laffayette": "(MyA)Laffayette.ttf",
            "vtcsupermarket": "(MyA)VTC Super Market.ttf",
            "321impact": "(MyE)321impact_1.ttf",
            "ac+dlabel": "(MyE)Ac+d Label_1.ttf",
            "androidnation": "(MyE)Android Nation_1.ttf",
            "badaboombb": "(MyE)BadaBoomBB_1.ttf",
            "beastwars": "(MyE)Beast Wars_2.ttf",
            "bottlerocketbb": "(MyE)BottleRocket BB_1.ttf",
            "carnivaleefreakshow": "(MyE)Carnivalee Freakshow_1.ttf",
            "carolingia": "(MyE)Carolingia_1.ttf",
            "cfonetwotrees": "(MyE)CF One Two Trees.ttf",
            "chinacat": "(MyE)Chinacat_2.ttf",
            "comicgeek": "(MyE)Comic Geek_2.ttf",
            "gastadabd": "(MyE)GastadaBd.ttf",
            "iwantmytr!": "(MyE)I Want My TR!_2.ttf",
            "iwantmyttr!": "(MyE)I Want My TTR!_2.ttf",
            "leaguegothic": "(MyE)League Gothic.ttf",
            "matteroffact": "(MyE)Matter Offact_2.ttf",
            "menofscience": "(MyE)Men of Science_2.ttf",
            "orangefizz": "(MyE)Orange Fizz_2.ttf",
            "pandoralimiter": "(MyE)Pandora Limiter_2.ttf",
            "sfslapstickcomicshaded": "(MyE)SF Slapstick Comic Shaded_2.ttf",
            "sharkcrash": "(MyE)Shark Crash_2.ttf",
            "shogunsclan": "(MyE)Shoguns Clan_2.ttf",
            "acaslonprobold": "ACaslonPro-Bold.otf",
            "acaslonprobolditalic": "ACaslonPro-BoldItalic.otf",
            "acaslonproitalic": "ACaslonPro-Italic.otf",
            "achafita": "Achafita_0.ttf",
            "achaflft": "Achaflft_0.ttf",
            "achafont": "Achafont_0.ttf",
            "achafout": "Achafout_0.ttf",
            "achafsex": "Achafsex_0.ttf",
            "acmesai": "acmesai.ttf",
            "actionsh": "Actionsh_0.ttf",
            "adinekirnbergscript": "AdineKirnberg-Script_0.ttf",
            "aerosol": "Aerosol.ttf",
            "antsypan": "ANTSYPAN.TTF",
            "bauerg": "BAUERG_.TTF",
            "brooklyn": "BROOKLYN.TTF",
            "bloodrac": "Bloodrac.TTF",
            "emporium": "EMPORIUM.TTF",
            "embossedblacknormal": "Embossed Black Normal.ttf",
            "embossedblackwide": "Embossed Black Wide.ttf",
            "embossedgermanica": "Embossed Germanica.ttf",
            "aaaiightfattr": "aaaiight-fatTR_1.ttf",
            "abaddon": "abaddon_0.TTF",
            "abbeym1": "abbey_m1_0.ttf",
            "aberatn": "aberatn_0.ttf",
            "arial": "arial.ttf",
            "arialbold": "arialbd.ttf",
            "arialbolditalic": "arialbi.ttf",
            "arialitalic": "ariali.ttf",
            "calibri": "calibri.ttf",
            "calibribold": "calibrib.ttf",
            "calibriitalic": "calibrii.ttf",
            "calibrilight": "calibril.ttf",
            "calibrili": "calibrili.ttf",
            "calibribolditalic": "calibriz.ttf",
            "engraversmt": "ENGR.TTF",
            "franklingothicbook": "FRABK.TTF",
            "franklingothicbookitalic": "FRABKIT.TTF",
            "freestylescript": "FREESCPT.TTF",
            "gigi": "GIGI.TTF",
            "edwardianscriptitc": "ITCEDSCR.TTF",
            "kunstlerscript": "KUNSTLER.TTF",
            "monotypecorsiva": "MTCORSVA.TTF",
            "ravie": "RAVIE.TTF",
            "snapitc": "SNAP____.TTF",
            "arialblack": "arialbd.ttf",
            "tahoma": "tahoma.ttf",
            "timesnewroman": "times.ttf",
            "timesnewromanbold": "timesbd.ttf",
            "timesnewromanbolditalic": "timesbi.ttf",
            "timesnewromanitalic": "timesi.ttf",
            "verdana": "verdana.ttf",
            "verdanabold": "verdanab.ttf",
            "verdanaitalic": "verdanai.ttf",
            "verdanabolditalic": "verdanaz.ttf"
        };
        
        return specials[simple] || `${simple}.ttf`;
    };
    
    const sTheme = metadata.pdfHeaderDesign || 'auto';
    const sFont1 = metadata.pdfHeaderFont1 || 'auto';
    const sFont2 = metadata.pdfHeaderFont2 || 'auto';
    const sFont3 = metadata.pdfHeaderFont3 || 'auto';

    // Grade detection for defaults
    const gradeMatch = subjectName.match(/\d+/);
    const grade = gradeMatch ? gradeMatch[0] : null;

    let finalTheme = sTheme;
    if (sTheme === 'auto') {
        if (grade === '9') finalTheme = '9';
        else if (grade === '10') finalTheme = '1';
        else if (grade === '11') finalTheme = '2';
        else if (grade === '12') finalTheme = '7';
        else finalTheme = (((subHash % 11) + 1).toString());
    }

    const finalFont1 = (sFont1 === 'auto') ? "Snap ITC" : sFont1;
    const finalFont2 = (sFont2 === 'auto') ? "Arial Black" : sFont2;
    const finalFont3 = (sFont3 === 'auto') ? "Monotype Corsiva" : sFont3;

    const designType = finalTheme || '1';

    try {
        if (!pdfDoc._cachedFonts) pdfDoc._cachedFonts = {};
        const fetchAndEmbed = async (fName) => {
            try {
                if (!fName || fName === 'auto') return null;
                if (pdfDoc._cachedFonts[fName]) return pdfDoc._cachedFonts[fName];

                const fileName = getTtfFileName(fName);
                const urls = [
                    `fonts/${fileName}`,
                    `fonts/${fileName.toUpperCase()}`,
                    `fonts/${fName.replace(/\s+/g, '')}.ttf`,
                    `fonts/${fName.replace(/\s+/g, '-')}.ttf`
                ];
                
                for (const url of urls) {
                    try {
                        const bytes = await window.getFileBytes(url);
                        if (bytes && bytes.byteLength > 1000) {
                            const font = await pdfDoc.embedFont(bytes);
                            font._supportsTR = true; 
                            pdfDoc._cachedFonts[fName] = font;
                            console.log(`%c FONT SUCCESS: '${fName}' loaded from ${url}`, "color: #10b981;");
                            return font;
                        }
                    } catch (e) {}
                }
                
                console.warn(`%c FONT FAIL: Using Helvetica fallback for '${fName}'`, "color: #f59e0b;");
                const fallback = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
                pdfDoc._cachedFonts[fName] = fallback;
                return fallback;

            } catch(e) { 
                console.error(`Critical font error (${fName}):`, e); 
                return await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
            }
        };
        
        let [cf1, cf2, cf3, infoFont] = await Promise.all([
            fetchAndEmbed(finalFont1),
            fetchAndEmbed(finalFont2),
            fetchAndEmbed(finalFont3),
            fetchAndEmbed("Arial")
        ]);

        if (cf1) { schoolFont = cf1; console.log("Uygulanan Okul Fontu:", cf1.name || cf1.getName()); }
        if (cf2) { mainFont = cf2; console.log("Uygulanan Ana Font:", cf2.name || cf2.getName()); }
        if (cf3) { nameFont = cf3; console.log("Uygulanan İsim Fontu:", cf3.name || cf3.getName()); }
        if (!infoFont) infoFont = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica); // Fallback for labels
        
        // Expose infoFont to drawing helpers
        options.infoFont = infoFont;
    } catch(e) { console.warn("Dinamik font yükleme hatası", e); }

    const isOyss = !!options.isOyss;
    const margin = 14.17 * sf;
    const limitY = (isOyss ? 114 : 85.04) * sf;
    const outerStroke = 1.6 * sf;
    const strokeOffset = outerStroke / 2 + (1 * sf);
    const ox = margin + strokeOffset;
    const oy = height - limitY + strokeOffset;
    const ow = width - (margin * 2) - (strokeOffset * 2);
    const oh = limitY - margin - (strokeOffset * 2);

    if (isOyss) {
        page.drawRectangle({
            x: 0,
            y: height - limitY - (2 * sf),
            width: width,
            height: limitY + (2 * sf),
            color: rgb(1, 1, 1)
        });
    }

    const gap = 2 * sf;
    const ix = ox + gap;
    const iy = oy + gap;
    const iw = ow - (gap * 2);
    const ih = oh - (gap * 2);

    const leftW = 50.83 * sf; // 65 - 14.17 (0.5cm)
    const rightW = 85 * sf;
    const midW = iw - leftW - rightW;

    const oyssScale = isOyss ? (ih / (63.27 * sf)) : 1;
    const row3H = 25 * sf * oyssScale;
    const row2H = 19 * sf * oyssScale;
    const row1H = ih - row3H - row2H;

    const midCol2W = 44.17 * sf; // 30 + 14.17 (0.5cm)
    const midCol4W = 30 * sf;
    const midCol5W = 75 * sf;
    const midCol6W = 30 * sf;
    const midCol3W = midW - midCol2W - midCol4W - midCol5W - midCol6W;
    const getTranslations = (subject) => {
        const rawSub = (subject || '');
        const shortenedSub = window.shortenSubject ? window.shortenSubject(rawSub, 25) : rawSub;
        // Normalize for comparison
        const normalized = rawSub.replace(/İ/g, 'i').replace(/I/g, 'ı').replace(/ı/g, 'i').replace(/İ/g, 'i').toLowerCase();
        
        const isEnglish = normalized.includes('ingilizce') || normalized.includes('english');
        const isGerman = normalized.includes('almanca') || normalized.includes('deutsch');
        const isFrench = normalized.includes('fransizca') || normalized.includes('francais');

        let shortenedSubForHeader = rawSub;
        if (rawSub.length > 7) {
            shortenedSubForHeader = window.shortenSubject ? window.shortenSubject(rawSub, 7) : rawSub;
        }
        let translatedSubject = shortenedSubForHeader.replace(/i/g, 'İ').toUpperCase();

        if (isEnglish) {
            if (translatedSubject.includes('İNGİLİZCE')) translatedSubject = translatedSubject.replace(/İNGİLİZCE/g, 'ENGLISH');
            else if (translatedSubject.includes('INGILIZCE')) translatedSubject = translatedSubject.replace(/INGILIZCE/g, 'ENGLISH');
            translatedSubject = translatedSubject.replace(/İNG\./g, 'ENGLISH ').replace(/ING\./g, 'ENGLISH ');
            return { year: 'ACADEMIC YEAR', term: 'TERM', class: 'CLASS', no: 'NO', name: 'NAME SURNAME', room: 'ROOM', exam: 'EXAM', seat: 'SEAT', score: 'SCORE', written: 'WRITTEN EXAM', listening: 'LISTENING EXAM', listeningShort: 'LISTENING', subject: translatedSubject };
        }
        if (isGerman) {
            translatedSubject = translatedSubject.replace(/ALMANCA/g, 'DEUTSCH').replace(/ALM\./g, 'DEUTSCH');
            return { year: 'SCHULJAHR', term: 'HALBJAHR', class: 'KLASSE', no: 'NR', name: 'NAME VORNAME', room: 'RAUM', exam: 'PRÜFUNG', seat: 'PLATZ', score: 'PUNKTE', written: 'SCHRIFTLICHE PRÜFUNG', listening: 'HÖRPRÜFUNG', listeningShort: 'HÖREN', subject: translatedSubject };
        }
        if (isFrench) {
            translatedSubject = translatedSubject.replace(/FRANSIZCA/g, 'FRANÇAIS').replace(/FR\./g, 'FRANÇAIS');
            return { year: 'ANNÉE SCOLAIRE', term: 'SEMESTRE', class: 'CLASSE', no: 'N°', name: 'NOM PRÉNOM', room: 'SALLE', exam: 'EXAMEN', seat: 'PLACE', score: 'NOTE', written: 'EXAMEN ÉCRIT', listening: 'ÉPREUVE D\'ÉCOUTE', listeningShort: 'ÉCOUTE', subject: translatedSubject };
        }
        return { year: 'ÖĞRETİM YILI', term: 'DÖNEM', class: 'SINIFI', no: 'NO', name: 'ADI SOYADI', room: 'DERSLİK', exam: 'SINAV', seat: 'YER', score: 'PUAN', written: 'YAZILI SINAVI', listening: 'DİNLEME SINAVI', listeningShort: 'DİNLEME', subject: translatedSubject };
    };


    const lang = getTranslations(info?.subject);
    // Use an ultra-robust normalized string for language detection throughout header construction
    const normalizedSubForHeader = (info?.subject || '').replace(/İ/g, 'i').replace(/I/g, 'ı').replace(/ı/g, 'i').replace(/İ/g, 'i').toLowerCase();
    
    let termDom = '';
    try { const el = document.getElementById('academicTerm'); if (el) termDom = el.value; } catch (e) { }

    // Fallback chain: session object → DOM input → DataManager school settings → date-based auto-detect
    let rawTermInput = (sess.academicTerm || termDom || '').trim();
    if (!rawTermInput) {
        try {
            const schoolSettings = window.DataManager ? window.DataManager.getSchoolSettings() : null;
            rawTermInput = (schoolSettings && schoolSettings.academicTerm) ? schoolSettings.academicTerm : '';
        } catch (e) { }
    }
    if (!rawTermInput) {
        // Date-based auto-detect: Sep–Dec = I. Dönem, Jan = I. Dönem, Feb–Aug = II. Dönem
        const _m = new Date().getMonth() + 1; // 1-12
        rawTermInput = (_m >= 2 && _m <= 8) ? 'II' : 'I';
    }

    /**
     * Detects if the raw term string refers to Term 1 or Term 2.
     * Handles: "1", "2", "I", "II", "1.", "2.", "I.", "II.", "1. Dönem", "2. Dönem", etc.
     * Returns 1 or 2 (defaults to 1 if ambiguous).
     */
    const detectTermNumber = (raw) => {
        const s = raw.toUpperCase().trim();
        // Check for "2" or "II" indicators
        if (/\bII\b/.test(s) || /\b2\b/.test(s) || s.startsWith('II.') || s.startsWith('2.')) return 2;
        return 1;
    };

    const termNum = detectTermNumber(rawTermInput);

    // Format term string according to detected language
    let termStr;
    const isEnglishSubject = normalizedSubForHeader.includes('ingilizce') || normalizedSubForHeader.includes('english');
    const isGermanSubject = normalizedSubForHeader.includes('almanca') || normalizedSubForHeader.includes('deutsch');
    const isFrenchSubject = normalizedSubForHeader.includes('fransizca') || normalizedSubForHeader.includes('francais');

    if (isEnglishSubject) {
        termStr = termNum === 2 ? '2nd Term' : '1st Term';
    } else if (isGermanSubject) {
        termStr = termNum === 2 ? '2. Halbjahr' : '1. Halbjahr';
    } else if (isFrenchSubject) {
        termStr = termNum === 2 ? '2ème Semestre' : '1er Semestre';
    } else {
        // Turkish (default)
        termStr = termNum === 2 ? `II. ${lang.term}` : `I. ${lang.term}`;
    }
    const examNoStr = info?.examNo || metadata?.examNo || '';
    
    const getOrdinal = (n) => {
        const s = ["th", "st", "nd", "rd"], v = n % 100;
        return n + (s[(v - 20) % 10] || s[v] || s[0]);
    };

    const rawSchoolName = (school.name || '').replace(/i/g, 'İ').toUpperCase();
    let sName = rawSchoolName.split('').join(' ');
    if (schoolFont.widthOfTextAtSize(cleanTurkishChars(sName), 9 * sf) > midW) sName = rawSchoolName;

    let examText = '';
    const isUygulama = sess && sess.type && sess.type.toString().toLowerCase() === 'uygulama';
    const examTypeStrEng = isUygulama ? lang.listening : 'Exam';
    const examTypeStrOther = isUygulama ? lang.listening : lang.written;
    const examTypeStrTr = isUygulama ? lang.listening : 'SINAVI';

    if (isEnglishSubject) {
        // English: "2025-2026 ACADEMIC YEAR 1st Term 1st English Exam for 9th Graders"
        let engExamNo = getOrdinal(parseInt(examNoStr) || 1);
        let gradeLevel = (info?.subject || '').match(/\d+/);
        let gradeStr = gradeLevel ? ` for ${getOrdinal(parseInt(gradeLevel[0]))} Graders` : '';
        let subjectClean = (lang.subject || '').replace(/\d+/g, '').replace(/İ/g,'i').toLowerCase();
        subjectClean = subjectClean.charAt(0).toUpperCase() + subjectClean.slice(1).trim();
        examText = `${school.academicYear || ''} ${lang.year} ${termStr} ${engExamNo} ${subjectClean} ${examTypeStrEng}${gradeStr}`.toUpperCase();
    } else if (isGermanSubject || isFrenchSubject) {
        // German/French: use localized year, term and subject labels
        examText = `${school.academicYear || ''} ${lang.year} ${termStr} ${lang.subject || ''} ${examNoStr ? `${examNoStr}. ` : ''}${examTypeStrOther}`.toUpperCase();
    } else {
        // Turkish: "2023-2024 ÖĞRETİM YILI I. DÖNEM FİZİK 9 DERSİ 1. SINAVI"
        examText = `${school.academicYear || ''} ${lang.year} ${termStr} ${lang.subject || ''} DERSİ ${examNoStr ? `${examNoStr}. ` : ''}${examTypeStrTr}`.toUpperCase();
    }
    

    const drawExplicitOppositeFrame = (x, y, w, h, r, th, rColor) => {
        const col = rColor || rgb(0, 0, 0);
        page.drawLine({ start: { x: x + r, y: y + h }, end: { x: x + w - r, y: y + h }, thickness: th, color: col });
        page.drawLine({ start: { x: x + w, y: y + h - r }, end: { x: x + w, y: y + r }, thickness: th, color: col });
        page.drawLine({ start: { x: x + w - r, y: y }, end: { x: x + r, y: y }, thickness: th, color: col });
        page.drawLine({ start: { x: x, y: y + r }, end: { x: x, y: y + h - r }, thickness: th, color: col });
        if (r > 0) {
            const segs = 6;
            for (let j = 0; j < segs; j++) {
                const a1 = Math.PI / 2 + (Math.PI / 2) * (j / segs); const a2 = Math.PI / 2 + (Math.PI / 2) * ((j + 1) / segs);
                page.drawLine({ start: { x: x + r + r * Math.cos(a1), y: y + h - r + r * Math.sin(a1) }, end: { x: x + r + r * Math.cos(a2), y: y + h - r + r * Math.sin(a2) }, thickness: th, color: col });
            }
            for (let j = 0; j < segs; j++) {
                const a1 = 0 + (Math.PI / 2) * (j / segs); const a2 = 0 + (Math.PI / 2) * ((j + 1) / segs);
                page.drawLine({ start: { x: x + w - r + r * Math.cos(a1), y: y + h - r + r * Math.sin(a1) }, end: { x: x + w - r + r * Math.cos(a2), y: y + h - r + r * Math.sin(a2) }, thickness: th, color: col });
            }
            for (let j = 0; j < segs; j++) {
                const a1 = -Math.PI / 2 + (Math.PI / 2) * (j / segs); const a2 = -Math.PI / 2 + (Math.PI / 2) * ((j + 1) / segs);
                page.drawLine({ start: { x: x + w - r + r * Math.cos(a1), y: y + r + r * Math.sin(a1) }, end: { x: x + w - r + r * Math.cos(a2), y: y + r + r * Math.sin(a2) }, thickness: th, color: col });
            }
            for (let j = 0; j < segs; j++) {
                const a1 = Math.PI + (Math.PI / 2) * (j / segs); const a2 = Math.PI + (Math.PI / 2) * ((j + 1) / segs);
                page.drawLine({ start: { x: x + r + r * Math.cos(a1), y: y + r + r * Math.sin(a1) }, end: { x: x + r + r * Math.cos(a2), y: y + r + r * Math.sin(a2) }, thickness: th, color: col });
            }
        }
    };

    const drawLogo = async (lx, ly, dim) => {
        if (!school.logo) return;
        try {
            const bytes = await window.getFileBytes(school.logo);
            if (!bytes) return;
            let img;
            if (options.imageCache && options.imageCache[school.logo]) {
                img = options.imageCache[school.logo];
            } else {
                img = school.logo.toLowerCase().endsWith('.png') ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
                if (options.imageCache) options.imageCache[school.logo] = img;
            }
            page.drawImage(img, { x: lx, y: ly, width: dim, height: dim });
        } catch (e) { }
    };

    const drawStudentName = (tx, ty, tw, th) => {
        if (!info) return;
        let n = info.name.replace(/i/g, 'İ').toUpperCase();
        
        let sz;
        if (designType === '9') {
            // Atatürk teması için mevcut boyut (önceden %15 küçültülmüş)
            sz = Math.min(20.4, getFitSize(n, tw - 10 * sf, 23.8, nameFont));
        } else {
            // Diğer temalar için mevcut boyuttan ilave %15 daha küçültülmüş değerler
            // 20.4 * 0.85 = 17.34, 23.8 * 0.85 = 20.23
            sz = Math.min(17.34, getFitSize(n, tw - 10 * sf, 20.23, nameFont));
        }

        drawLeftText(n, tx, ty, tw, th, sz, nameFont);
        drawLeftText(n, tx + 0.3 * sf, ty, tw, th, sz, nameFont);
    };

    const drawCommon = (bx, by, bL, b2, b3, b4, b5, b6) => {
        const infoFont = options.infoFont || mainFont;
        drawCenterText(lang.class, bx, by + row3H - 8 * sf, bL, 8 * sf, 6, infoFont);
        drawCenterText(info?.class || '', bx, by - 2 * sf, bL, row3H, 16, infoFont);
        drawCenterText(lang.no, bx + bL, by + row3H - 8 * sf, b2, 8 * sf, 6, infoFont);
        drawCenterText(info?.no || '', bx + bL, by - 2 * sf, b2, row3H, 12, infoFont);
        drawStudentName(bx + bL + b2, by, b3, row3H);
        page.drawText(lang.room, { x: bx + bL + b2 + b3 + 2 * sf, y: by + row3H - 6.5 * sf, size: 5.5 * sf, font: infoFont, color: rgb(0.4, 0.4, 0.4) });
        drawCenterText(info?.room || '', bx + bL + b2 + b3, by - 2.5 * sf, b4, row3H, 11, infoFont);
        page.drawText(lang.exam, { x: bx + bL + b2 + b3 + b4 + 2 * sf, y: by + row3H - 6.5 * sf, size: 5.5 * sf, font: infoFont, color: rgb(0.4, 0.4, 0.4) });
        const activeSub = lang.subject || info?.subject || '';
        const shortSubInBox = window.shortenSubject ? window.shortenSubject(activeSub, 15) : activeSub;
        
        if (isUygulama) {
            const cl = cleanTurkishChars((shortSubInBox + ' ' + lang.listeningShort).toUpperCase(), infoFont).toString();
            let s_sz = 9.5 * sf;
            let tw = infoFont ? infoFont.widthOfTextAtSize(cl, s_sz) : cl.length * (s_sz * 0.6);
            if (tw > b5 - 18 * sf) {
                s_sz = 7.5 * sf;
                tw = infoFont ? infoFont.widthOfTextAtSize(cl, s_sz) : cl.length * (s_sz * 0.6);
            }
            
            const totalW = tw + 14 * sf; // text width + icon + gap
            const startX = bx + bL + b2 + b3 + b4 + (b5 - totalW) / 2;
            
            const ty = by - 2.5 * sf + (row3H / 2) - (s_sz * 0.35);
            page.drawText(cl, { x: startX, y: ty, size: s_sz, font: infoFont, color: rgb(0, 0, 0) });
            
            const spX = startX + tw + 4 * sf;
            const spY = by - 2.5 * sf + (row3H / 2) - 4 * sf;
            const col = rgb(0, 0, 0); // solid black for prominence
            
            // Draw bold speaker box and cone
            page.drawRectangle({ x: spX, y: spY + 2.5*sf, width: 2.5*sf, height: 3*sf, color: col });
            for(let i = 0; i <= 6; i++) {
                const step = i * 0.5 * sf;
                const h = 3*sf + step * (5*sf / (3*sf));
                page.drawLine({ start: { x: spX + 2.5*sf + step, y: spY + 4*sf - h/2 }, end: { x: spX + 2.5*sf + step, y: spY + 4*sf + h/2 }, thickness: 0.6*sf, color: col });
            }
            // Draw bold sound waves
            page.drawLine({ start: { x: spX + 7.5*sf, y: spY + 2.5*sf }, end: { x: spX + 7.5*sf, y: spY + 5.5*sf }, thickness: 1.5*sf, color: col });
            page.drawLine({ start: { x: spX + 10*sf, y: spY + 1*sf }, end: { x: spX + 10*sf, y: spY + 7*sf }, thickness: 1.5*sf, color: col });
        } else {
            drawCenterText(shortSubInBox.toUpperCase(), bx + bL + b2 + b3 + b4, by - 2.5 * sf, b5, row3H, 9.5, infoFont);
        }

        page.drawText(lang.seat, { x: bx + bL + b2 + b3 + b4 + b5 + 2 * sf, y: by + row3H - 6.5 * sf, size: 5.5 * sf, font: infoFont, color: rgb(0.4, 0.4, 0.4) });
        drawCenterText(info?.seat || '', bx + bL + b2 + b3 + b4 + b5, by - 2.5 * sf, b6, row3H, 14, infoFont);
    };

    const drawDivs = (bx, by, bL, b2, b3, b4, b5, col, th) => {
        let c = bx + bL; page.drawLine({ start: { x: c, y: by }, end: { x: c, y: by + row3H }, thickness: th, color: col });
        c += b2; page.drawLine({ start: { x: c, y: by }, end: { x: c, y: by + row3H }, thickness: th, color: col });
        c += b3; page.drawLine({ start: { x: c, y: by }, end: { x: c, y: by + row3H }, thickness: th, color: col });
        c += b4; page.drawLine({ start: { x: c, y: by }, end: { x: c, y: by + row3H }, thickness: th, color: col });
        c += b5; page.drawLine({ start: { x: c, y: by }, end: { x: c, y: by + row3H }, thickness: th, color: col });
    };

    if (designType === '1') {
        drawExplicitOppositeFrame(ox, oy, ow, oh, 6 * sf, 1.5 * sf);
        drawExplicitOppositeFrame(ix, iy, iw, ih, 4 * sf, 0.5 * sf);
        const rad = 3.5 * sf;
        [ix + rad + 1 * sf, ix + iw - rad - 1 * sf].forEach(tx => { [iy + rad + 1 * sf, iy + ih - rad - 1 * sf].forEach(ty => { page.drawCircle({ x: tx, y: ty, size: rad, color: rgb(0.85, 0.85, 0.85), borderColor: rgb(0, 0, 0), borderWidth: 0.5 * sf }); }); });
        page.drawLine({ start: { x: ix + leftW, y: iy }, end: { x: ix + leftW, y: iy + ih }, thickness: 0.75 * sf });
        page.drawLine({ start: { x: ix + leftW + midW, y: iy }, end: { x: ix + leftW + midW, y: iy + ih }, thickness: 0.75 * sf });
        drawDivs(ix, iy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, rgb(0, 0, 0), 0.75 * sf);
        page.drawLine({ start: { x: ix + leftW, y: iy + row3H + row2H }, end: { x: ix + leftW + midW, y: iy + row3H + row2H }, thickness: 0.75 * sf });
        page.drawLine({ start: { x: ix, y: iy + row3H }, end: { x: ix + leftW + midW, y: iy + row3H }, thickness: 0.75 * sf });
        drawCenterText(sName, ix + leftW, iy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 11, schoolFont), schoolFont);
        drawCenterText(examText, ix + leftW, iy + row3H, midW, row2H, getFitSize(examText, midW, 14), mainFont);
        page.drawText(lang.score, { x: ix + leftW + midW + 5 * sf, y: iy + ih - 10 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: rgb(0.5, 0.5, 0.5) });
        if (info) drawCommon(ix, iy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        const lDim = 26 * sf;
        await drawLogo(ix + (leftW - lDim) / 2, iy + row3H + (ih - row3H - lDim) / 2, lDim);
    } else if (designType === '2') {
        // Modern Tasarım
        drawExplicitOppositeFrame(ox, oy, ow, oh, 0, 1 * sf);
        const notch = 4 * sf;
        page.drawRectangle({ x: ox - notch / 2, y: oy + oh / 2 - notch, width: notch, height: notch * 2, color: rgb(1, 1, 1), borderColor: rgb(0, 0, 0), borderWidth: 1 * sf });
        page.drawRectangle({ x: ox + ow - notch / 2, y: oy + oh / 2 - notch, width: notch, height: notch * 2, color: rgb(1, 1, 1), borderColor: rgb(0, 0, 0), borderWidth: 1 * sf });
        page.drawRectangle({ x: ox, y: oy + oh - 3 * sf, width: ow, height: 3 * sf, color: rgb(0.3, 0.3, 0.3) });
        page.drawRectangle({ x: ox, y: oy, width: ow, height: oh - 3 * sf, color: rgb(0.97, 0.97, 0.97) });
        const gc = rgb(0.8, 0.8, 0.8);
        page.drawLine({ start: { x: ox + leftW, y: oy }, end: { x: ox + leftW, y: oy + oh - 3 * sf }, thickness: 1 * sf, color: gc });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy }, end: { x: ox + leftW + midW, y: oy + oh - 3 * sf }, thickness: 1 * sf, color: gc });
        page.drawLine({ start: { x: ox + leftW, y: oy + row3H + row2H }, end: { x: ox + leftW + midW, y: oy + row3H + row2H }, thickness: 1 * sf, color: gc });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 1 * sf, color: gc });
        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, gc, 1 * sf);
        drawCenterText(sName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 12, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 15), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 12 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: rgb(0.4, 0.4, 0.4) });
        const lDim = 28 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);
    } else if (designType === '3') {
        const ac = rgb(0.2, 0.3, 0.5);
        drawExplicitOppositeFrame(ox, oy, ow, oh, 10 * sf, 1 * sf, ac);
        drawExplicitOppositeFrame(ox + 2 * sf, oy + 2 * sf, ow - 4 * sf, oh - 4 * sf, 8 * sf, 0.5 * sf, rgb(0.7, 0.7, 0.7));
        const rd = 3 * sf;
        [ox + 10 * sf, ox + ow - 10 * sf].forEach(tx => { [oy + 10 * sf, oy + oh - 10 * sf].forEach(ty => { page.drawCircle({ x: tx, y: ty, size: rd, color: rgb(1, 1, 1), borderColor: ac, borderWidth: 1 * sf }); }); });
        page.drawRectangle({ x: ox + leftW, y: oy + row3H, width: midW, height: row1H + row2H, color: rgb(0.98, 0.98, 0.99) });
        page.drawLine({ start: { x: ox + leftW, y: oy }, end: { x: ox + leftW, y: oy + oh }, thickness: 1 * sf, color: ac });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy }, end: { x: ox + leftW + midW, y: oy + oh }, thickness: 1 * sf, color: ac });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 1 * sf, color: ac });
        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, rgb(0.7, 0.7, 0.7), 1 * sf);
        drawCenterText(sName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 12, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 13), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 10 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: ac });
        const lDim = 25 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);
    } else if (designType === '4') {
        const dr = rgb(0.45, 0.08, 0.08); const gd = rgb(0.72, 0.53, 0.04);
        page.drawRectangle({ x: ox, y: oy, width: ow, height: oh, color: rgb(0.99, 0.98, 0.94) });
        drawExplicitOppositeFrame(ox, oy, ow, oh, 0, 2 * sf, dr);
        drawExplicitOppositeFrame(ox + 3 * sf, oy + 3 * sf, ow - 6 * sf, oh - 6 * sf, 0, 0.75 * sf, gd);
        const kw = 60 * sf; const kh = 6 * sf;
        page.drawEllipse({ x: ox + ow / 2, y: oy + oh, xScale: kw, yScale: kh, color: rgb(0.99, 0.98, 0.94), borderColor: dr, borderWidth: 1 * sf });
        page.drawEllipse({ x: ox + ow / 2, y: oy, xScale: kw, yScale: kh, color: rgb(0.99, 0.98, 0.94), borderColor: dr, borderWidth: 1 * sf });
        page.drawLine({ start: { x: ox + leftW, y: oy }, end: { x: ox + leftW, y: oy + oh }, thickness: 1 * sf, color: gd });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy }, end: { x: ox + leftW + midW, y: oy + oh }, thickness: 1 * sf, color: gd });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 1 * sf, color: dr });
        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, gd, 0.5 * sf);
        drawCenterText(sName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 12, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 14), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 10 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: dr });
        const lDim = 28 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);

        // Ottoman Icon: Dagger (Hancer)
        const hx = ox + 4 * sf, hy = oy + oh - 8 * sf;
        page.drawLine({ start: { x: hx, y: hy }, end: { x: hx + 10 * sf, y: hy + 4 * sf }, thickness: 1.5 * sf, color: gd }); // blade
        page.drawCircle({ x: hx, y: hy, size: 1.5 * sf, color: dr }); // hilt base
    } else if (designType === '5') {
        const ink = rgb(0.1, 0.1, 0.1); const red = rgb(0.78, 0.1, 0.18);
        page.drawLine({ start: { x: ox, y: oy + oh }, end: { x: ox + ow, y: oy + oh }, thickness: 2.5 * sf, color: ink });
        page.drawLine({ start: { x: ox - 5 * sf, y: oy + oh + 2 * sf }, end: { x: ox + 15 * sf, y: oy + oh + 2 * sf }, thickness: 2 * sf, color: red });
        page.drawLine({ start: { x: ox + ow - 15 * sf, y: oy + oh + 2 * sf }, end: { x: ox + ow + 5 * sf, y: oy + oh + 2 * sf }, thickness: 2 * sf, color: red });
        page.drawRectangle({ x: ox + leftW + midW + 5 * sf, y: oy + oh - 25 * sf, width: rightW - 10 * sf, height: 20 * sf, color: rgb(1, 1, 1), borderColor: red, borderWidth: 1 * sf });
        drawCenterText(lang.score, ox + leftW + midW + 5 * sf, oy + oh - 25 * sf, rightW - 10 * sf, 20 * sf, 8, options.infoFont || mainFont);
        page.drawLine({ start: { x: ox + leftW, y: oy + row3H }, end: { x: ox + leftW, y: oy + oh - 5 * sf }, thickness: 0.5 * sf, color: rgb(0.7, 0.7, 0.7) });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + ow, y: oy + row3H }, thickness: 0.5 * sf, color: ink });
        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, rgb(0.8, 0.8, 0.8), 0.5 * sf);
        drawCenterText(sName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 12, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 14), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        const lDim = 28 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);

        // Japanese Icon: Sword (Kilic/Katana)
        const sx = ox + 5 * sf, sy = oy + oh - 6 * sf;
        page.drawLine({ start: { x: sx, y: sy }, end: { x: sx + 12 * sf, y: sy }, thickness: 1 * sf, color: ink }); // blade
        page.drawCircle({ x: sx + 3 * sf, y: sy, size: 1.5 * sf, color: red }); // tsuba
    } else if (designType === '6') {
        const ed = rgb(0.24, 0.16, 0.11); const em = rgb(0.53, 0.35, 0.22);
        page.drawRectangle({ x: ox, y: oy, width: ow, height: oh, color: rgb(0.97, 0.95, 0.92) });
        drawExplicitOppositeFrame(ox, oy, ow, oh, 12 * sf, 2 * sf, ed);
        for (let k = 0; k < 12; k++) {
            const tx = ox + (ow / 12) * k + 5 * sf;
            page.drawRectangle({ x: tx, y: oy + oh - 2 * sf, width: 4 * sf, height: 4 * sf, color: em, rotate: degrees(45) });
            page.drawRectangle({ x: tx, y: oy - 2 * sf, width: 4 * sf, height: 4 * sf, color: em, rotate: degrees(45) });
        }
        page.drawLine({ start: { x: ox + leftW, y: oy }, end: { x: ox + leftW, y: oy + oh }, thickness: 1 * sf, color: ed });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy }, end: { x: ox + leftW + midW, y: oy + oh }, thickness: 1 * sf, color: ed });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 1.5 * sf, color: em });
        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, ed, 0.75 * sf);
        drawCenterText(sName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 12, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 14), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 10 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: ed });
        const lDim = 28 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);
    } else if (designType === '7') {
        // LATIN THEME
        const stone = rgb(0.29, 0.29, 0.29); const paper = rgb(0.98, 0.98, 0.94);
        page.drawRectangle({ x: ox, y: oy, width: ow, height: oh, color: paper });
        drawExplicitOppositeFrame(ox, oy, ow, oh, 0, 1.5 * sf, stone);
        drawExplicitOppositeFrame(ox + 3 * sf, oy + 3 * sf, ow - 6 * sf, oh - 6 * sf, 0, 0.5 * sf, stone);
        const colW = 6 * sf;
        [ox, ox + ow - colW].forEach(tx => {
            page.drawRectangle({ x: tx, y: oy, width: colW, height: oh, color: stone });
            page.drawLine({ start: { x: tx + colW / 2, y: oy + 5 * sf }, end: { x: tx + colW / 2, y: oy + oh - 5 * sf }, thickness: 0.5 * sf, color: paper });
        });
        page.drawLine({ start: { x: ox + leftW, y: oy }, end: { x: ox + leftW, y: oy + oh }, thickness: 1 * sf, color: stone });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy }, end: { x: ox + leftW + midW, y: oy + oh }, thickness: 1 * sf, color: stone });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 1 * sf, color: stone });
        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, stone, 0.75 * sf);
        drawCenterText(sName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 11, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 14), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 10 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: stone });
        const lDim = 28 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);

        // Latin Icon: Chili Pepper (Aci Biber)
        const cx_ = ox + 6 * sf, cy_ = oy + oh - 7 * sf;
        page.drawEllipse({ x: cx_, y: cy_, xScale: 4 * sf, yScale: 2 * sf, color: rgb(0.8, 0, 0), rotate: degrees(-30) }); // pepper body
        page.drawLine({ start: { x: cx_ - 2 * sf, y: cy_ + 1 * sf }, end: { x: cx_ - 4 * sf, y: cy_ + 3 * sf }, thickness: 1 * sf, color: rgb(0, 0.5, 0) }); // stem
    } else if (designType === '8') {
        // ARABIC THEME
        const emerald = rgb(0, 0.41, 0.31); const gold = rgb(0.83, 0.69, 0.22);
        page.drawRectangle({ x: ox, y: oy, width: ow, height: oh, color: rgb(0.99, 0.96, 0.9) });
        drawExplicitOppositeFrame(ox, oy, ow, oh, 10 * sf, 2 * sf, emerald);
        const diamondSz = 4 * sf;
        for (let k = 0; k < ow / (diamondSz * 3); k++) {
            const tx = ox + k * diamondSz * 3 + diamondSz;
            page.drawRectangle({ x: tx, y: oy + oh - 2 * sf, width: diamondSz, height: diamondSz, color: gold, rotate: degrees(45) });
            page.drawRectangle({ x: tx, y: oy - 2 * sf, width: diamondSz, height: diamondSz, color: gold, rotate: degrees(45) });
        }
        page.drawLine({ start: { x: ox + leftW, y: oy }, end: { x: ox + leftW, y: oy + oh }, thickness: 1.5 * sf, color: emerald });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy }, end: { x: ox + leftW + midW, y: oy + oh }, thickness: 1.5 * sf, color: emerald });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 1.2 * sf, color: emerald });
        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, emerald, 1 * sf);
        const spacedName = sName.length > 20 ? sName : sName.split('').join(' ');
        drawCenterText(spacedName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(spacedName, midW, 10.5, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H + 2 * sf, midW, row2H - 4 * sf, getFitSize(examText, midW, 13.5), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W);
        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 10 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: emerald });
        const lDim = 30 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);

        // Arabic Icon: Snake (Yilan)
        const snX = ox + 8 * sf, snY1 = oy + oh - 8 * sf, snY2 = oy + oh - 4 * sf;
        page.drawLine({ start: { x: snX, y: snY1 }, end: { x: snX + 4 * sf, y: snY1 + 2 * sf }, thickness: 1 * sf, color: emerald });
        page.drawLine({ start: { x: snX + 4 * sf, y: snY1 + 2 * sf }, end: { x: snX + 2 * sf, y: snY2 }, thickness: 1 * sf, color: emerald });
        page.drawCircle({ x: snX + 2 * sf, y: snY2, size: 0.8 * sf, color: gold }); // snake head
    } else if (designType === '9') {
        // Atatürk Teması (v3 Görsel Çerçeve + Düzenlemeler)
        const cmToPt = 28.35;
        const cropBottom = 0.5 * cmToPt * sf;
        const baseLimitPt = isOyss ? 114 : (3 * cmToPt);
        const targetH = (baseLimitPt + 4.17) * sf - cropBottom; // Expansion +1mm (Total +4.17 points from base)
        const extraW = 1.0 * cmToPt * sf;
        const shiftLeft = 5.67 * sf; // 2mm move to left

        const drawH = Math.max(oh, targetH);
        const drawW = ow + extraW + shiftLeft;
        const drawX = ox - shiftLeft;

        // Move bottom limit to precisely 3cm (height - 85.05pt) or OYSS limit from top
        const drawY = height - (baseLimitPt * sf); 

        try {
            const headerUrl = 'img/ata_header_v4.png';
            const headerBytes = await window.getFileBytes(headerUrl);
            if (headerBytes) {
                let headerImg;
                if (options.imageCache && options.imageCache[headerUrl]) {
                    headerImg = options.imageCache[headerUrl];
                } else {
                    headerImg = await pdfDoc.embedPng(headerBytes);
                    if (options.imageCache) options.imageCache[headerUrl] = headerImg;
                }
                page.drawImage(headerImg, { x: drawX, y: drawY, width: drawW, height: drawH });
            }
        } catch (e) { console.warn("Ata header v3 load failed", e); }

        const textNarrow = 3.0 * cmToPt * sf;
        const textUp = 1 * cmToPt * sf;
        const contentMidW = ow - 100 * sf - textNarrow;
        const contentX = ox + 50 * sf + (textNarrow / 2);

        // Stabilized contentBaseY to keep text fixed while header grows up
        const d9LowTextShift = 4.8 * sf; // Adjusted shift for 3cm height
        const contentBaseY = drawY - cropBottom + (oh * 0.15) + textUp + (10.5 * sf) - d9LowTextShift + (isOyss ? (row3H - 25 * sf) : 0); 
        const d9Oy = drawY + 2.835 * sf; // Moved student info box 1mm (2.835pt) UP from bottom limit

        // School name position: 1mm down relative to the content base
        drawCenterText(sName.toUpperCase(), contentX, contentBaseY + 13.5 * sf, contentMidW, row1H, getFitSize(sName.toUpperCase(), contentMidW, 11, schoolFont), schoolFont);
        drawCenterText(examText, contentX, contentBaseY, contentMidW, row2H, getFitSize(examText, contentMidW, 13), mainFont);

        const sNameStr = sName.toUpperCase();
        const sSize = getFitSize(sNameStr, contentMidW, 11, schoolFont);
        const twName = schoolFont ? schoolFont.widthOfTextAtSize(cleanTurkishChars(sNameStr), sSize * sf) : cleanTurkishChars(sNameStr).length * (sSize * sf * 0.6);
        
        const examSize = getFitSize(examText, contentMidW, 13);
        const twExam = mainFont ? mainFont.widthOfTextAtSize(cleanTurkishChars(examText), examSize * sf) : cleanTurkishChars(examText).length * (examSize * sf * 0.6);
        
        const widestText = Math.max(twName, twExam);
        const startX = contentX + Math.max(0, (contentMidW - widestText) / 2);

        const logoDim = 26 * sf;
        const logoX = startX - logoDim - (8 * sf);
        const logoY = contentBaseY + (13.5 * sf + row1H - logoDim) / 2;
        await drawLogo(logoX, logoY, logoDim);

        const scoreDivX = ox + leftW + midW;

        // Yatay Çizgi: Sol sütun bitişinden Puan sütunu başlangıcına kadar
        const lineX1 = (ox + leftW);
        const lineX2 = (scoreDivX);
        const lineY = contentBaseY - 0.75 * sf; // Moved significantly up to ensure visibility (approx 1.5mm higher than the previous 0.5mm attempt)
        page.drawLine({ start: { x: lineX1, y: lineY }, end: { x: lineX2, y: lineY }, thickness: 0.5 * sf, color: rgb(0, 0, 0) });

        const gc = rgb(0.8, 0.8, 0.8);
        const lineTopY = (drawY + drawH) - 8.505 * sf;
        if (info) {
            const d9LeftW = leftW + 15 * sf;
            const d9MidCol2W = midCol2W - 15 * sf;
            const d9MidCol3W = midCol3W;

            // Alttaki dikey ayraçlar (Yatay çizgi kullanıcı isteğiyle kaldırıldı)
            drawDivs(ox, d9Oy, d9LeftW, d9MidCol2W, d9MidCol3W, midCol4W, midCol5W, gc, 0.5 * sf);
            // ALT ÇİZGİ KALDIRILDI

            // Puan yazısının soluna dikey çizgi (YER kutusu sağındaki çizgi) - Üstten 3mm (8.5pt) kısaltıldı
            page.drawLine({ start: { x: scoreDivX, y: d9Oy }, end: { x: scoreDivX, y: lineTopY }, thickness: 0.5 * sf, color: gc });

            const infoFont = options.infoFont || mainFont;
            drawRightText(lang.class, ox, d9Oy + row3H - 8 * sf, d9LeftW, 8 * sf, 6, infoFont);
            drawRightText(info.class || '', ox, d9Oy - 2 * sf, d9LeftW, row3H, 16, infoFont);

            drawCenterText(lang.no, ox + d9LeftW, d9Oy + row3H - 8 * sf, d9MidCol2W, 8 * sf, 6, infoFont);
            drawCenterText(info.no || '', ox + d9LeftW, d9Oy - 2 * sf, d9MidCol2W, row3H, 12, infoFont);
            drawStudentName(ox + d9LeftW + d9MidCol2W, d9Oy, d9MidCol3W, row3H);
            page.drawText(lang.room, { x: ox + d9LeftW + d9MidCol2W + d9MidCol3W + 2 * sf, y: d9Oy + row3H - 6.5 * sf, size: 5.5 * sf, font: infoFont, color: rgb(0.4, 0.4, 0.4) });
            drawCenterText(info.room || '', ox + d9LeftW + d9MidCol2W + d9MidCol3W, d9Oy - 2.5 * sf, midCol4W, row3H, 11, infoFont);
            page.drawText(lang.exam, { x: ox + d9LeftW + d9MidCol2W + d9MidCol3W + midCol4W + 2 * sf, y: d9Oy + row3H - 6.5 * sf, size: 5.5 * sf, font: infoFont, color: rgb(0.4, 0.4, 0.4) });
            const activeSub = lang.subject || info?.subject || '';
            const shortSubInBox = window.shortenSubject ? window.shortenSubject(activeSub, 15) : activeSub;
            if (isUygulama) {
                const cl = cleanTurkishChars((shortSubInBox + ' ' + lang.listeningShort).toUpperCase(), infoFont).toString();
                let s_sz = 9.5 * sf;
                let tw = infoFont ? infoFont.widthOfTextAtSize(cl, s_sz) : cl.length * (s_sz * 0.6);
                if (tw > midCol5W - 18 * sf) {
                    s_sz = 7.5 * sf;
                    tw = infoFont ? infoFont.widthOfTextAtSize(cl, s_sz) : cl.length * (s_sz * 0.6);
                }
                const totalW = tw + 14 * sf;
                const startX = ox + d9LeftW + d9MidCol2W + d9MidCol3W + midCol4W + (midCol5W - totalW) / 2;
                const ty = d9Oy - 2.5 * sf + (row3H / 2) - (s_sz * 0.35);
                page.drawText(cl, { x: startX, y: ty, size: s_sz, font: infoFont, color: rgb(0, 0, 0) });
                
                const spX = startX + tw + 4 * sf;
                const spY = d9Oy - 2.5 * sf + (row3H / 2) - 4 * sf;
                const col = rgb(0, 0, 0);

                // Draw bold speaker box and cone
                page.drawRectangle({ x: spX, y: spY + 2.5*sf, width: 2.5*sf, height: 3*sf, color: col });
                for(let i = 0; i <= 6; i++) {
                    const step = i * 0.5 * sf;
                    const h = 3*sf + step * (5*sf / (3*sf));
                    page.drawLine({ start: { x: spX + 2.5*sf + step, y: spY + 4*sf - h/2 }, end: { x: spX + 2.5*sf + step, y: spY + 4*sf + h/2 }, thickness: 0.6*sf, color: col });
                }
                // Draw bold sound waves
                page.drawLine({ start: { x: spX + 7.5*sf, y: spY + 2.5*sf }, end: { x: spX + 7.5*sf, y: spY + 5.5*sf }, thickness: 1.5*sf, color: col });
                page.drawLine({ start: { x: spX + 10*sf, y: spY + 1*sf }, end: { x: spX + 10*sf, y: spY + 7*sf }, thickness: 1.5*sf, color: col });
            } else {
                drawCenterText(shortSubInBox.toUpperCase(), ox + d9LeftW + d9MidCol2W + d9MidCol3W + midCol4W, d9Oy - 2.5 * sf, midCol5W, row3H, 9.5, infoFont);
            }
            page.drawText(lang.seat, { x: ox + d9LeftW + d9MidCol2W + d9MidCol3W + midCol4W + midCol5W + 2 * sf, y: d9Oy + row3H - 6.5 * sf, size: 5.5 * sf, font: infoFont, color: rgb(0.4, 0.4, 0.4) });
            drawCenterText(info.seat || '', ox + d9LeftW + d9MidCol2W + d9MidCol3W + midCol4W + midCol5W, d9Oy - 2.5 * sf, midCol6W, row3H, 14, infoFont);
        }
        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: lineTopY - 10 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: rgb(0.2, 0.2, 0.2) });

    } else if (designType === '10') {
        // CLOUD THEME (FLATTER CURVES: 4x Length, Original Bulge)
        const edgeColor = rgb(0.1, 0.1, 0.1);
        const cloudWhite = rgb(1, 1, 1);
        page.drawRectangle({ x: ox, y: oy, width: ow, height: oh, color: cloudWhite });

        // Geometry: R=20, Offset=12 -> Protrusion=8, Length=32 (~4x original 8-9)
        const r = 20 * sf, offset = 12 * sf, segLen = 32 * sf;
        const drawFlatterEdge = (x1, y1, x2, y2, isVert, isTopRight) => {
            const dist = isVert ? Math.abs(y2 - y1) : Math.abs(x2 - x1);
            const count = Math.max(1, Math.round(dist / segLen));
            const step = dist / count;
            const sign = isTopRight ? 1 : -1;
            for (let i = 0; i < count; i++) {
                const mid = (i + 0.5) * step;
                const cx = isVert ? x1 + offset * sign : x1 + mid;
                const cy = isVert ? y1 + mid : y1 + offset * sign;
                page.drawCircle({ x: cx, y: cy, size: r, color: cloudWhite, borderColor: edgeColor, borderWidth: 1 * sf });
            }
        };
        drawFlatterEdge(ox, oy + oh, ox + ow, oy + oh, false, false); // Top (center is below line)
        drawFlatterEdge(ox, oy, ox + ow, oy, false, true);          // Bottom (center is above line)
        drawFlatterEdge(ox, oy, ox, oy + oh, true, true);           // Left (center is to right)
        drawFlatterEdge(ox + ow, oy, ox + ow, oy + oh, true, false); // Right (center is to left)

        // Inner mask to clean up the interiors of the large circles
        page.drawRectangle({ x: ox + 1 * sf, y: oy + 1 * sf, width: ow - 2 * sf, height: oh - 2 * sf, color: cloudWhite });

        // Internal lines
        page.drawLine({ start: { x: ox + leftW, y: oy }, end: { x: ox + leftW, y: oy + oh }, thickness: 0.5 * sf, color: edgeColor });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy }, end: { x: ox + leftW + midW, y: oy + oh }, thickness: 0.5 * sf, color: edgeColor });
        page.drawLine({ start: { x: ox, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 0.5 * sf, color: edgeColor });

        drawDivs(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, edgeColor, 0.5 * sf);
        drawCenterText(sName, ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName, midW, 11, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 14), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W, 0);

        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 12 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: edgeColor });
        const lDim = 28 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);
    } else if (designType === '11') {
        // SAWTOOTH THEME (TESTERE DİŞİ)
        const darkMetal = rgb(0.2, 0.2, 0.2); const lightGray = rgb(0.96, 0.96, 0.96);
        page.drawRectangle({ x: ox, y: oy, width: ow, height: oh, color: lightGray });

        // Sawtooth Path Generator
        const stPts = [];
        const toothD = 5 * sf;
        const tCountW = Math.floor(ow / toothD);
        const tCountH = Math.floor(oh / toothD);
        const actW = ow / tCountW;
        const actH = oh / tCountH;

        // Top Edge (Left to Right)
        for (let i = 0; i < tCountW; i++) { stPts.push({ x: ox + i * actW, y: oy + oh }); stPts.push({ x: ox + i * actW + actW / 2, y: oy + oh - toothD }); }
        stPts.push({ x: ox + ow, y: oy + oh });
        // Right Edge (Top to Bottom)
        for (let i = 0; i < tCountH; i++) { stPts.push({ x: ox + ow, y: oy + oh - i * actH }); stPts.push({ x: ox + ow - toothD, y: oy + oh - i * actH - actH / 2 }); }
        stPts.push({ x: ox + ow, y: oy });
        // Bottom Edge (Right to Left)
        for (let i = 0; i < tCountW; i++) { stPts.push({ x: ox + ow - i * actW, y: oy }); stPts.push({ x: ox + ow - i * actW - actW / 2, y: oy + toothD }); }
        stPts.push({ x: ox, y: oy });
        // Left Edge (Bottom to Top)
        for (let i = 0; i < tCountH; i++) { stPts.push({ x: ox, y: oy + i * actH }); stPts.push({ x: ox + toothD, y: oy + i * actH + actH / 2 }); }
        stPts.push({ x: ox, y: oy + oh });

        for (let i = 0; i < stPts.length - 1; i++) {
            page.drawLine({ start: stPts[i], end: stPts[i + 1], thickness: 1 * sf, color: darkMetal });
        }

        // Inner boundary constraints so content doesn't hit teeth
        const tOff = toothD + 1 * sf;

        page.drawLine({ start: { x: ox + leftW, y: oy + tOff }, end: { x: ox + leftW, y: oy + oh - tOff }, thickness: 1 * sf, color: darkMetal });
        page.drawLine({ start: { x: ox + leftW + midW, y: oy + tOff }, end: { x: ox + leftW + midW, y: oy + oh - tOff }, thickness: 1 * sf, color: darkMetal });
        page.drawLine({ start: { x: ox + tOff, y: oy + row3H }, end: { x: ox + leftW + midW, y: oy + row3H }, thickness: 1 * sf, color: darkMetal });

        drawDivs(ox, oy + tOff, leftW, midCol2W, midCol3W, midCol4W, midCol5W, darkMetal, 0.75 * sf);
        drawCenterText(sName.toUpperCase(), ox + leftW, oy + row3H + row2H, midW, row1H, getFitSize(sName.toUpperCase(), midW, 11, schoolFont), schoolFont);
        drawCenterText(examText, ox + leftW, oy + row3H, midW, row2H, getFitSize(examText, midW, 14), mainFont);
        if (info) drawCommon(ox, oy, leftW, midCol2W, midCol3W, midCol4W, midCol5W, midCol6W, tOff);

        page.drawText(lang.score, { x: ox + leftW + midW + 5 * sf, y: oy + oh - 12 * sf, size: 7 * sf, font: options.infoFont || mainFont, color: darkMetal });
        const lDim = 28 * sf;
        await drawLogo(ox + (leftW - lDim) / 2, oy + row3H + (oh - row3H - lDim) / 2, lDim);
    }
    } catch (globalErr) {
        console.error("renderStudentPDFHeader CRITICAL:", globalErr);
    }
};

window.openSafePdf = function (url, title = 'PDF Görüntüleyici', existingWin = null) {
    // Google Drive linklerini iframe uyumlu /preview formatına çevir
    if (url.includes('drive.google.com') && !url.includes('/preview')) {
        // Regex ile /view veya /edit kısımlarını yakalayıp /preview ile değiştir
        url = url.replace(/\/(view|edit)(\?.*)?$/, '/preview');
        
        // Eğer hala /preview yoksa ve dosya ID'si varsa (d/ID formatı)
        if (!url.includes('/preview')) {
            const driveIdMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
            if (driveIdMatch) {
                url = `https://drive.google.com/file/d/${driveIdMatch[1]}/preview`;
            }
        }
    }

    const isFirefox = /Firefox\//i.test(navigator.userAgent);
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile || (isFirefox && url.startsWith('blob:'))) {
        // Firefox'un yerleşik PDF.js görüntüleyicisinde doğrudan blob URL açmak kendi yazdırma/indirme araç çubuğunu sorunsuz çalıştırır (about:blank içi blob iframe kısıtına takılmaz)
        if (existingWin && !existingWin.closed) {
            existingWin.location.href = url;
            return existingWin;
        }
        const ffWin = window.open(url, '_blank');
        if (ffWin) return ffWin;
    }

    let newWin = (existingWin && !existingWin.closed) ? existingWin : null;
    if (!newWin) {
        try { newWin = window.open('', '_blank'); } catch (e) { newWin = null; }
    }

    if (!newWin) {
        // Firefox / Safari katı pop-up engelleyicisi devreye girdiyse kullanıcı tıklamasıyla (gerçek <a target="_blank"> etiketi üzerinden) kesin açılmasını sağla:
        if (window.Swal) {
            window.Swal.fire({
                title: title || 'Belge Hazır',
                html: `Döküman hazırlandı. Yeni sekmede görüntülemek ve yazdırmak için aşağıdaki butona tıklayın:<br><br>
                       <a href="${url}" target="_blank" rel="noopener" onclick="setTimeout(() => { if (window.Swal) window.Swal.close(); }, 150);"
                          style="display:inline-flex;align-items:center;justify-content:center;gap:8px;background:#4f46e5;color:#fff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:700;font-size:1rem;box-shadow:0 4px 12px rgba(79,70,229,0.3);">
                          <i class="fa-solid fa-up-right-from-square"></i> Sekmede Aç ve Yazdır
                       </a>`,
                icon: 'success',
                showConfirmButton: false,
                showCancelButton: true,
                cancelButtonText: 'Kapat'
            });
        }
        return null;
    }

    newWin.document.open();
    newWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>${title}</title>
            <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
            <style>
                body, html { margin: 0; padding: 0; height: 100%; overflow: hidden; background: #525659; }
                iframe { width: 100%; height: 100%; border: none; }
                .floating-print-btn { 
                    position: fixed; bottom: 30px; right: 30px; width: 60px; height: 60px; 
                    background: #4f46e5; color: white; border: none; border-radius: 50%; 
                    cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,0.3); 
                    display: flex; align-items: center; justify-content: center; 
                    font-size: 24px; z-index: 10000; transition: all 0.3s; 
                }
                .floating-print-btn:hover { background: #4338ca; transform: scale(1.1); }
                @media print { .floating-print-btn { display: none !important; } }
            </style>
        </head>
        <body>
            <iframe src="${url}" name="printFrame"></iframe>
            <button class="floating-print-btn" onclick="try { window.frames['printFrame'].focus(); window.frames['printFrame'].print(); } catch(e) { window.print(); }" title="Yazdır">
                <i class="fas fa-print"></i>
            </button>
            <script>
                window.onload = function() {
                    setTimeout(() => { try { window.frames['printFrame'].focus(); } catch(e) {} }, 500);
                };
            </script>
        </body>
        </html>
    `);
    newWin.document.close();
    return newWin;
};
