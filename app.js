        import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
        import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, getDoc, getDocs, deleteDoc, deleteField, onSnapshot, query, where, writeBatch, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
        import { getAuth, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
        import { getStorage, ref as storageRef, uploadString, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

        // Keep the raw amount text until validation. Native number inputs can display
        // an invalid edit while returning an empty .value, or discard a minus/comma.
        function parseInvoiceAmountValue(raw) {
            const text = String(raw ?? '').trim().replace(/^\u2212/, '-');
            // A comma is accepted only as an unambiguous decimal separator (1-2 digits).
            // No grouping, trailing signs, exponents, currency text or partial parsing.
            const plain = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text);
            const decimalComma = /^[+-]?(?:\d+,\d{1,2}|,\d{1,2})$/.test(text);
            if (!plain && !decimalComma) return NaN;
            const amount = Number(decimalComma ? text.replace(',', '.') : text);
            return Number.isFinite(amount) ? amount : NaN;
        }
        function readInvoiceAmount() {
            return parseInvoiceAmountValue(document.getElementById('invoiceAmountInput').value);
        }

        // מצב הזנת זיכוי: הסימון מאפשר להזין את הסכום החיובי כפי שמופיע במסמך.
        // האחסון נשאר חתום (סכום < 0 = זיכוי) כדי שהדוחות, הסיכומים, הייצוא וההדפסות לא ישתנו.
        function isCreditModeOn() {
            const cb = document.getElementById('creditModeToggle');
            return Boolean(cb && cb.checked);
        }
        function readEffectiveInvoiceAmount() {
            const v = readInvoiceAmount();
            if (!Number.isFinite(v)) return v;
            return isCreditModeOn() ? -Math.abs(v) : v;
        }
        function setCreditMode(on) {
            const cb = document.getElementById('creditModeToggle');
            if (!cb) return;
            cb.checked = Boolean(on);
            updateCreditModeUI();
        }
        function updateCreditModeUI() {
            const text = document.getElementById('creditModeLabel');
            const hint = document.getElementById('creditModeHint');
            const label = document.getElementById('amountLabel');
            const isDelivery = scanMode === 'delivery';
            const on = isCreditModeOn();
            if (text) text.textContent = isDelivery ? 'זיכוי / החזרה (תעודת משלוח)' : 'חשבונית זיכוי - מזינים את הסכום החיובי כפי שמופיע במסמך';
            if (hint) hint.innerText = !on ? '' : isDelivery
                ? 'הזן את הסכום בלי מינוס, אם הוא מופיע בתעודה. הכמויות יקוזזו בהתאמת תעודות המשלוח.'
                : 'הסכום יישמר כזיכוי (סכום שלילי). אין צורך להזין מינוס.';
            if (label) label.innerText = isDelivery
                ? (on ? 'סכום הזיכוי (₪) - אם מופיע:' : 'סכום התעודה (₪) - אם מופיע:')
                : (on ? 'סכום הזיכוי (₪) - כפי שמופיע במסמך:' : (scanMode === 'income' ? 'סכום החשבונית (₪):' : 'סכום לתשלום (₪):'));
        }

        window.onCreditModeChange = function() {
            const cb = document.getElementById('creditModeToggle');
            const input = document.getElementById('invoiceAmountInput');
            // סימון זיכוי כשהשדה כבר מכיל מינוס: מציגים את הערך המוחלט - הסימון עצמו מספיק.
            if (cb && cb.checked && input) {
                const v = parseInvoiceAmountValue(input.value);
                if (Number.isFinite(v) && v < 0) input.value = String(Math.abs(v));
            }
            updateCreditModeUI();
            if (scanMode === 'delivery') refreshPriceAlerts(false);
        };
        function warnInvalidInvoiceAmount() {
            const input = document.getElementById('invoiceAmountInput');
            const amount = parseInvoiceAmountValue(input.value);
            const credit = isCreditModeOn();
            const message = !input.value.trim()
                ? (credit
                    ? '⚠️ לא הוזן סכום. הזן את סכום הזיכוי כפי שמופיע במסמך (למשל 100.00) - הוא יישמר כסכום שלילי.'
                    : '⚠️ לא הוזן סכום. הזן סכום לתשלום, או סכום שלילי לזיכוי (למשל ‎-100.00).')
                : amount === 0
                    ? (credit
                        ? '⚠️ סכום הזיכוי לא יכול להיות 0.'
                        : '⚠️ סכום החשבונית לא יכול להיות 0. לזיכוי יש להזין סכום שלילי.')
                    : (credit
                        ? '⚠️ הסכום לא נקלט כמספר תקין. הזן ספרות ונקודה או פסיק עשרוני (למשל 100.00). אין להזין מפרידי אלפים.'
                        : '⚠️ הסכום לא נקלט כמספר תקין. הזן ספרות, נקודה או פסיק עשרוני, ומינוס אחד בתחילת הסכום לזיכוי (למשל ‎-100.00). אין להזין מפרידי אלפים.');
            alert(message);
            input.focus();
            return false;
        }

        const firebaseConfig = {
            apiKey: "AIzaSyASfs5MXS62ehM1kVSj0pudOEUGUh37BYI",
            authDomain: "work-schedule-17c39.firebaseapp.com",
            projectId: "work-schedule-17c39",
            storageBucket: "work-schedule-17c39.firebasestorage.app",
            messagingSenderId: "708640197618",
            appId: "1:708640197618:web:c3731ecf7c7ef80fd3396b"
        };

        const app = initializeApp(firebaseConfig);
        let db;
        try {
            // מטמון מקומי: אפשר להוסיף מסמכים גם בלי אינטרנט, והם יסונכרנו כשהחיבור חוזר
            db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }, 'invoices');
        } catch (e) { db = getFirestore(app, 'invoices'); }
        const storage = getStorage(app);
        const fbAuth = getAuth(app);
        const INVOICE_AUTH_URL = "https://invoiceauth-vngzfxix3a-uc.a.run.app";

        // כניסה לשרת: הסיסמה נבדקת בשרת (לא בדפדפן). מחזיר 'ok' | 'wrong' | 'locked' | 'network'
        async function serverLogin(pass, newPass) {
            try {
                const body = { rid: RESTAURANT_ID, password: pass };
                if (newPass != null) body.newPassword = newPass;
                const r = await fetch(INVOICE_AUTH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                if (r.status === 403) return 'wrong';
                if (r.status === 429) return 'locked';
                if (r.status === 400 && newPass != null) return 'weak';
                if (!r.ok) return 'network';
                const j = await r.json();
                await signInWithCustomToken(fbAuth, j.token);
                return 'ok';
            } catch (e) { console.warn('serverLogin failed', e); return 'network'; }
        }
        async function hasSession() {
            try {
                await fbAuth.authStateReady();
                if (!fbAuth.currentUser) return false;
                const t = await fbAuth.currentUser.getIdTokenResult();
                return t.claims.invApp === true && t.claims.rid === RESTAURANT_ID;
            } catch (e) { return false; }
        }
        function loginMsg(r) {
            if (r === 'wrong') alert('סיסמה שגויה!');
            else if (r === 'locked') alert('יותר מדי נסיונות. נסה שוב בעוד כמה דקות.');
            else alert('שגיאה בחיבור לרשת.');
        }
        // כניסה בטביעת אצבע / חלון חסד: אם אין חיבור פעיל לשרת, מבקשים סיסמה
        async function enterAppWithSession() {
            if (await hasSession()) { enterApp(); return true; }
            const raw = await appPrompt('הקלד סיסמת מנהל:', '', { password: true });
            if (raw === null) return false;
            const r = await serverLogin(raw.trim());
            if (r !== 'ok') { loginMsg(r); return false; }
            enterApp();
            return true;
        }

        if (window.pdfjsLib) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        }

        function sanitizeRestaurantId(raw) {
            const cleaned = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
            return cleaned || '';
        }

        let RESTAURANT_ID = '';

        function getSettingsDoc(docName) { return doc(db, `${RESTAURANT_ID}_settings`, docName); }
        function getInvoicesCollection() { return collection(db, `${RESTAURANT_ID}_invoices`); }

        function esc(value) {
            return String(value ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        // עוטף Promise בהגבלת זמן - אם הפעולה לא מסתיימת תוך ms מילישניות, נכשלת עם שגיאה
        // במקום להישאר תקועה לנצח (למשל אפלוד תמונה על רשת חלשה/לא יציבה).
        function withTimeout(promise, ms, label) {
            return Promise.race([
                promise,
                new Promise((_, reject) => setTimeout(() => reject(new Error(`חריגת זמן (${label || 'פעולה'}) - הרשת איטית מדי או לא מגיבה.`)), ms))
            ]);
        }

        // כשאין אינטרנט הכתיבה נשמרת בתור המקומי ולא מחכים לאישור השרת (אחרת השמירה הייתה "נתקעת")
        function ackOrQueue(promise, ms, label) {
            if (navigator.onLine === false) { promise.catch(() => {}); return Promise.resolve(); }
            return withTimeout(promise, ms, label);
        }

        function bytesToHex(buf) {
            return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        }
        function hexToBytes(hex) {
            const out = new Uint8Array(hex.length / 2);
            for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
            return out;
        }
        async function hashPassword(pass, saltHex) {
            const enc = new TextEncoder();
            const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
            const bits = await crypto.subtle.deriveBits(
                { name: "PBKDF2", salt: hexToBytes(saltHex), iterations: 150000, hash: "SHA-256" },
                keyMaterial, 256
            );
            return bytesToHex(bits);
        }
        const LEGACY_DEFAULT_PASSWORD = "1212";

        function updateRestaurantTag() {
            const tagEl = document.getElementById('restaurantTag');
            if (tagEl) tagEl.textContent = RESTAURANT_ID ? `עסק: ${RESTAURANT_ID}` : '';
        }

        const DEFAULT_RESTAURANT_ID = 'yoko';

        function initRestaurantId() {
            const fromUrl = sanitizeRestaurantId(new URLSearchParams(window.location.search).get('r'));
            let fromStorage = '';
            try { fromStorage = sanitizeRestaurantId(localStorage.getItem('work_schedule_restaurant_id')); } catch (e) { console.warn(e); }
            RESTAURANT_ID = fromUrl || fromStorage || DEFAULT_RESTAURANT_ID;
            updateRestaurantTag();

            if (!RESTAURANT_ID) {
                document.getElementById('lockedView').innerHTML =
                    `<h2>שגיאה בזיהוי עסק</h2><p style="font-size:0.9em; color:#555;">אנא בדוק את הכתובת בשורת הכתובות בדפדפן, או הוסף מזהה עסק תקין בפרמטר.</p>`;
                return false;
            }
            return true;
        }

        window.unlockApp = async function() {
            if (!RESTAURANT_ID) return;
            const rawPass = await appPrompt("הקלד סיסמת מנהל:", "", { password: true });
            if (rawPass === null) return;
            const r = await serverLogin(rawPass.trim());
            if (r !== 'ok') { loginMsg(r); return; }
            enterApp();
            offerBiometricEnroll();
        };

        // ================= כניסה בטביעת אצבע (WebAuthn) =================
        // האימות נעשה במכשיר עצמו; הסיסמה נשארת תמיד כגיבוי. נשמר רק מזהה האישור (לא טביעת האצבע).
        const bioKey = () => 'invoices_bio_cred_' + RESTAURANT_ID;
        const bioAskedKey = () => 'invoices_bio_asked_' + RESTAURANT_ID;
        const b64uEnc = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const b64uDec = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        async function bioSupported() {
            try {
                return !!(window.PublicKeyCredential && navigator.credentials &&
                    await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
            } catch (e) { return false; }
        }
        function bioEnrolled() { try { return !!localStorage.getItem(bioKey()); } catch (e) { return false; } }

        // ---- חלון חסד: אחרי כניסה מוצלחת, אם האפליקציה נסגרה/ברקע פחות מ-15 דקות (למשל שיתוף חשבונית אליה) - לא נועלים שוב ----
        const UNLOCK_GRACE_MS = 15 * 60 * 1000;
        const lastActiveKey = () => 'invoices_last_active_' + RESTAURANT_ID;
        let appUnlocked = false;
        function markActive() {
            if (!appUnlocked) return;
            try { localStorage.setItem(lastActiveKey(), String(Date.now())); } catch (e) { console.warn(e); }
        }
        function withinGrace() {
            try {
                const last = parseInt(localStorage.getItem(lastActiveKey()) || '0', 10);
                return last > 0 && (Date.now() - last) < UNLOCK_GRACE_MS;
            } catch (e) { return false; }
        }
        setInterval(function () { if (document.visibilityState === 'visible') markActive(); }, 2000);
        document.addEventListener('visibilitychange', markActive);
        window.addEventListener('pagehide', markActive);
        window.addEventListener('load', function () {
            if (RESTAURANT_ID && withinGrace()) enterAppWithSession();
        });

        function enterApp() {
            appUnlocked = true; markActive();
            document.getElementById('lockedView').classList.add('hidden');
            document.getElementById('mainView').classList.remove('hidden');
            initInvoicesModule();
            consumeSharedFiles();
        }

        // קבצים ששותפו לאפליקציה מתוך אפליקציה אחרת (Share Target) - נשמרו ע"י sw.js
        async function consumeSharedFiles() {
            try {
                if (!('caches' in window)) return;
                if (!(await caches.has('shared-files'))) return;
                const c = await caches.open('shared-files');
                const reqs = await c.keys();
                const files = [];
                for (const r of reqs) {
                    const res = await c.match(r);
                    if (!res) continue;
                    const blob = await res.blob();
                    const name = decodeURIComponent(res.headers.get('X-Name') || 'shared');
                    files.push(new File([blob], name, { type: res.headers.get('Content-Type') || blob.type }));
                }
                // Remove cached originals only after the queue has persisted them.
                try { history.replaceState(null, '', location.pathname); } catch (e) { console.warn(e); }
                if (!files.length) return;
                await queueImportedFiles(files, 'shared');
                for (const req of reqs) await c.delete(req);
            } catch (e) { console.warn('shared files failed', e); alert('לא כל הקבצים המשותפים נוספו להמתנה. המקור נשמר לניסיון חוזר בפתיחה הבאה.\n' + e.message); }
        }

        async function refreshBiometricUI() {
            const supported = await bioSupported();
            const enrolled = supported && bioEnrolled();
            const loginBtn = document.getElementById('bioLoginBtn');
            if (loginBtn) loginBtn.classList.toggle('hidden', !enrolled);
            const box = document.getElementById('bioSettings');
            const tgl = document.getElementById('bioToggleBtn');
            if (box && tgl) {
                box.classList.toggle('hidden', !supported);
                tgl.textContent = enrolled ? '🔐 כבה כניסה בטביעת אצבע' : '🔐 הפעל כניסה בטביעת אצבע';
            }
        }

        async function enrollBiometric() {
            try {
                const rnd = n => crypto.getRandomValues(new Uint8Array(n));
                const cred = await navigator.credentials.create({ publicKey: {
                    challenge: rnd(32),
                    rp: { name: 'ניהול חשבוניות', id: location.hostname },
                    user: { id: rnd(16), name: 'manager', displayName: 'מנהל' },
                    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
                    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
                    timeout: 60000
                } });
                localStorage.setItem(bioKey(), b64uEnc(cred.rawId));
                showToast('✅ כניסה בטביעת אצבע הופעלה', 'ok');
                return true;
            } catch (e) {
                if (!(e && e.name === 'NotAllowedError')) alert('לא ניתן להפעיל טביעת אצבע בסביבה הזו (ייתכן שהאפליקציה לא תומכת). הכניסה בסיסמה ממשיכה לעבוד.');
                return false;
            } finally { refreshBiometricUI(); }
        }

        window.unlockWithBiometric = async function() {
            if (!RESTAURANT_ID) return;
            try {
                await navigator.credentials.get({ publicKey: {
                    challenge: crypto.getRandomValues(new Uint8Array(32)),
                    rpId: location.hostname,
                    allowCredentials: [{ type: 'public-key', id: b64uDec(localStorage.getItem(bioKey())), transports: ['internal'] }],
                    userVerification: 'required',
                    timeout: 60000
                } });
                await enterAppWithSession();
            } catch (e) {
                if (e && e.name !== 'NotAllowedError') alert('הזיהוי בטביעת אצבע נכשל. היכנס עם סיסמה.');
            }
        };

        window.toggleBiometric = async function() {
            if (bioEnrolled()) {
                if (!await appConfirm('לכבות כניסה בטביעת אצבע במכשיר הזה?')) return;
                try { localStorage.removeItem(bioKey()); } catch (e) { console.warn(e); }
                showToast('כניסה בטביעת אצבע כובתה');
                refreshBiometricUI();
            } else { await enrollBiometric(); }
        };

        // אחרי כניסה מוצלחת בסיסמה - מציעים להפעיל (פעם אחת בלבד לכל מכשיר)
        async function offerBiometricEnroll() {
            try {
                if (bioEnrolled() || localStorage.getItem(bioAskedKey()) || !(await bioSupported())) return;
                localStorage.setItem(bioAskedKey(), '1');
                if (await appConfirm('להפעיל כניסה בטביעת אצבע במכשיר הזה?\nהסיסמה תמשיך לעבוד כגיבוי.', { ok: 'הפעל', cancel: 'לא עכשיו' })) await enrollBiometric();
            } catch (e) { console.warn(e); }
        }
        window.addEventListener('load', refreshBiometricUI);

        const DEFAULT_SUPPLIERS = [
            "אמיגה", "אבי-קדו", "בכור שיווק דגים", "קוקורייצ'ו", "מנצח ומספר", "שטראוס גן",
            "סגלולייב", "דים סאם", "ג'ומונים", "וולט קור", "מ.ר כליות", "שוריורות", "א.ב שיווק בשר",
            "יצחקאוטופרסט", "הוד", "שורטסטול", "איטון תעשיות", "נסט לפאש'", "אמוס הרחיצה", "סוופור דגן",
            "בדיק", "חזמוש", "מים ואנרגיה", "מחזגים", "טין בית", "סיביטוב", "וולטס", "מחזוריות",
            "גודיי", "sfd", "יוחאי קייצון", "בלקו", "פירי יגן", "אייסווסיו 4 מיי"
        ];

        let suppliersList = DEFAULT_SUPPLIERS.slice();
        let customersList = [];
        let customersReady = Promise.resolve();
        let customersAvailable = false;
        const cleanCustomerNames = names => [...new Set((Array.isArray(names) ? names : [])
            .filter(n => typeof n === 'string').map(n => n.trim()).filter(n => n && n !== '-'))];
        async function initialiseCustomers() {
            const ref = getSettingsDoc('customers_list');
            const existing = await getDoc(ref);
            let seed = [];
            if (!existing.exists()) {
                const incomes = await getDocs(query(getInvoicesCollection(), where('docType', '==', 'income')));
                seed = cleanCustomerNames(incomes.docs.map(d => incomeCustomerName(d.data())));
            }
            const names = await runTransaction(db, async tx => {
                const snap = await tx.get(ref);
                if (snap.exists()) {
                    if (!Array.isArray(snap.data().customers)) throw new Error('רשימת הלקוחות אינה תקינה');
                    return cleanCustomerNames(snap.data().customers);
                }
                tx.set(ref, { customers: seed });
                return seed;
            });
            customersList = names;
            customersAvailable = true;
            renderSupplierSelect(); renderCustomerManageList();
        }
        async function persistNewCustomer(name) {
            await customersReady;
            if (!customersAvailable) throw new Error('רשימת הלקוחות לא נטענה. לא בוצע שינוי ברשימת הספקים.');
            const ref = getSettingsDoc('customers_list');
            const names = await runTransaction(db, async tx => {
                const snap = await tx.get(ref);
                const current = snap.exists() ? snap.data().customers : customersList;
                if (!Array.isArray(current)) throw new Error('רשימת הלקוחות אינה תקינה');
                const updated = cleanCustomerNames([...current, name]);
                tx.set(ref, { customers: updated }, { merge: true });
                return updated;
            });
            customersList = names;
            renderSupplierSelect(); renderCustomerManageList();
        }
        window.addCustomerToList = async function() {
            const input = document.getElementById('newCustomerNameInput');
            const name = input.value.trim();
            if (!name) return;
            try { await persistNewCustomer(name); input.value = ''; }
            catch (e) { alert('שמירת הלקוח נכשלה: ' + e.message); }
        };
        function renderCustomerManageList() {
            const box = document.getElementById('customerListManage');
            if (box) box.innerHTML = customersAvailable
                ? (customersList.length ? customersList.map(n => '<div class="supplier-manage-item">' + esc(n) + '</div>').join('') : 'אין לקוחות ברשימה. אפשר להוסיף לקוח חדש.')
                : 'רשימת הלקוחות עדיין לא נטענה.';
        }
        let monthlyInvoices = [];
        let monthlyIncome = [];            // חשבוניות הכנסה של החודש הנבחר - נשמרות בנפרד, לא נכנסות לדוח הספקים/גרפים
        let recognizedImageBase64 = null;
        let recognizedItemsList = [];
        let recognizedChargesList = [];        // חיובים נפרדים (הובלה/אגרה/הנחת עיגול) כפי שנקראו - נשמרים עם החשבונית
        let recognizedTaxIds = [];             // מזהי מנפיק כפי שנקראו (ע.מ/ח.פ עם תוויות) - נשמרים עם החשבונית
        let recognizedSubtotalBeforeVat = null; // סכום לפני מע"מ כפי שמודפס
        let recognizedVatAmount = null;         // סכום מע"מ כפי שמודפס
        let editingInvoiceId = null;
        // מזהה קבוע למסמך חדש לאורך כל ניסיונות השמירה באותו טופס: אם שמירה חרגה בזמן אך בפועל הצליחה,
        // ניסיון חוזר ידרוס את אותו מסמך במקום ליצור כפילות
        let pendingNewDocId = null;
        function docIdForSave() { return editingInvoiceId || pendingNewDocId || (pendingNewDocId = makeInvoiceId()); }
        let customReportEdits = {};

        // ---- מצב סריקה (חשבונית / תעודת משלוח), ריבוי עמודים ומחירון ----
        let scanMode = 'invoice';            // 'invoice' | 'delivery'
        let monthlyNotes = [];               // תעודות משלוח של החודש הנבחר
        let supplierAliases = { names: {}, taxIds: {} };   // כינויי ספקים שנלמדו (שם מנורמל / ח.פ. -> שם ספק ברשימה)
        let lastRecognizedSupplierRaw = '';  // השם/ח.פ. שה-AI זיהה בסריקה האחרונה (ללמידת כינוי)
        let lastRecognizedTaxId = '';
        let autoDetectedDocType = null;
        let handwrittenNotesList = [];       // [{text, type, item, printedQty, handwrittenQty, keep}]
        let cameraPages = [];                // עמודים שצולמו במצלמה עד לעיבוד
        let cameraMode = 'invoice';
        let recognizedPageCount = 1;
        let editingOriginalKind = null;      // 'invoice' | 'delivery' - הסוג של המסמך הקיים בזמן עריכה (לזיהוי המרה)
        let currentScanPages = [];           // עמודי הסריקה הנוכחית (base64) - לצורך הוספת עמודים
        let splitScanState = null;           // {groups, pages, results, idx} - פיצול קובץ שיש בו כמה מסמכים עם מספרים שונים
        let currentScanResults = [];         // תוצאות זיהוי לכל עמוד
        let selectedScanPages = [];          // לכל עמוד בסריקה: true = לשמור ולהעלות, false = לדלג (ברירת מחדל: הכול מסומן)
        let lockedScanPages = [];            // עמוד שכבר נשמר ברשומה קיימת: נעול לבחירה, אין העברת בעלות בלי כוונה
        let currentScanThumbs = [];          // תמונות ממוזערות לבורר העמודים
        let previewBuildToken = 0;           // מונע מבנייה ישנה של התצוגה לדרוס בנייה חדשה
        let scanPreviewPromise = Promise.resolve();   // השמירה ממתינה לו כדי שהתמונה תתאים לעמודים שסומנו
        let appendingToScan = false;         // המצלמה פתוחה להוספת עמוד למסמך הקיים
        let lastAutoAmount = null;           // הסכום שהמערכת מילאה אוטומטית (כדי לא לדרוס עריכה ידנית)
        let currentPriceChanges = { ups: [], downs: [] };
        const priceBookCache = {};           // ספק -> { מפתח פריט -> רשומת מחיר אחרון }
        const MAX_SCAN_PAGES = 8;
        const PRICE_ALERT_MIN_PERCENT = 1;   // עלייה/ירידה קטנה מזה (באחוזים) לא תסומן

        function getCurrentMonthKey() {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
        }
        function getSelectedInvoiceMonth() {
            const el = document.getElementById('invoiceMonthSelect');
            return (el && el.value) ? el.value : getCurrentMonthKey();
        }

        // One owner from the first async preparation step through review. No implicit retries.
        let recognitionFlow=null, recognitionSequence=0, cameraRecognitionFlow=null;
        function recognitionReviewOpen(){
            return Boolean(splitScanState || document.getElementById('splitReviewEnd') || !document.getElementById('invoiceConfirmForm')?.classList.contains('hidden'));
        }
        function recognitionCurrent(flow){return Boolean(flow && recognitionFlow===flow);}
        function recognitionBusy(){return recognitionFlow?.phase==='busy';}
        function beginRecognitionFlow(append=false){
            if(recognitionBusy() || splitNavigationBusy || (recognitionReviewOpen()&&!append) || (append&&!recognitionReviewOpen())){
                document.querySelectorAll('.recognition-block-notice').forEach(e=>e.remove());
                const notice=showToast(recognitionBusy()?'זיהוי כבר בתהליך. אין צורך ללחוץ שוב.':'יש בדיקה פתוחה. סיים אותה או צא ממנה לפני פתיחת קובץ אחר.');
                if(notice){notice.classList.add('recognition-notice','recognition-block-notice');}
                return null;
            }
            const flow={id:++recognitionSequence,phase:'busy',append};recognitionFlow=flow;
            window.beginRecognitionNotices?.(flow.id);
            setRecognitionControlsDisabled(true);return flow;
        }
        function settleRecognitionFlow(flow){
            if(!recognitionCurrent(flow))return;
            document.querySelectorAll('.recognition-block-notice').forEach(e=>e.remove());
            flow.phase=recognitionReviewOpen()?'review':'idle';
            if(flow.phase==='idle')recognitionFlow=null;
            setRecognitionControlsDisabled(false);
        }
        function releaseRecognitionReview(){
            if(recognitionBusy())return;
            recognitionFlow=null;document.querySelectorAll('.recognition-block-notice').forEach(e=>e.remove());setRecognitionControlsDisabled(false);
        }
        async function runRecognitionFlow(append,flow,action){
            const owner=!flow;
            if(flow && (!recognitionCurrent(flow)||flow.phase!=='busy'))return;
            flow ||= beginRecognitionFlow(append);if(!flow)return;
            try{return await action(flow);}finally{if(owner)settleRecognitionFlow(flow);}
        }
        function recognitionError(flow,message){
            if(recognitionCurrent(flow)){if(window.showRecognitionNotice)window.showRecognitionNotice(message,flow.id);else alert(message);}
        }

        // ---- מודאל מצלמה חיה (getUserMedia) ----
        let cameraStream = null;
        let cameraOpenGen = 0;   // מונה פתיחות - מונע דליפת מצלמה אם המשתמש ביטל בזמן שההרשאה עוד ממתינה

        
        // פותח מצלמה ומנסה לקבל פריים לאורך (גובה > רוחב) כשהמסך לאורך — אחרת המצלמה נותנת פריים לרוחב עם פסים שחורים
        async function openPortraitStream() {
            const portrait = window.innerHeight >= window.innerWidth;
            const env = { ideal: "environment" };
            const attempts = portrait ? [
                { facingMode: env, width: { ideal: 1536 }, height: { ideal: 2048 }, aspectRatio: { ideal: 3 / 4 } },
                { facingMode: env, width: { ideal: 1080 }, height: { ideal: 1440 }, aspectRatio: { ideal: 3 / 4 } },
                { facingMode: env, width: { ideal: 2048 }, height: { ideal: 1536 }, aspectRatio: { ideal: 3 / 4 } },
                { facingMode: env, width: { ideal: 1080 }, height: { ideal: 1920 } },
                { facingMode: env, aspectRatio: { ideal: 3 / 4 } }
            ] : [
                { facingMode: env, width: { ideal: 2048 }, height: { ideal: 1536 }, aspectRatio: { ideal: 4 / 3 } }
            ];
            for (const v of attempts) {
                let s;
                try { s = await navigator.mediaDevices.getUserMedia({ video: v, audio: false }); } catch (e) { continue; }
                const st = s.getVideoTracks()[0].getSettings ? s.getVideoTracks()[0].getSettings() : {};
                const isPortraitFrame = st.width && st.height ? st.height > st.width : true;
                if (!portrait || isPortraitFrame) return s;
                // הפריים יצא לרוחב למרות שהמסך לאורך - משחררים את המצלמה כדי שהניסיון הבא יוכל לפתוח מחדש
                s.getTracks().forEach(t => t.stop());
            }
            return await navigator.mediaDevices.getUserMedia({ video: { facingMode: env }, audio: false });
        }

        window.openCameraModal = async function(mode, keepPages, append) {
            if(!keepPages){const flow=beginRecognitionFlow(Boolean(append));if(!flow)return;cameraRecognitionFlow=flow;}
            else if(!recognitionCurrent(cameraRecognitionFlow))return;
            cameraMode = (mode === 'delivery') ? 'delivery' : 'invoice';
            scanMode = cameraMode;
            if (!keepPages) { cameraPages = []; appendingToScan = Boolean(append); }
            const overlay = document.getElementById('cameraModalOverlay');
            const video = document.getElementById('cameraModalVideo');
            const errorBox = document.getElementById('cameraModalError');
            errorBox.classList.add('hidden');
            errorBox.innerText = '';
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                recognitionError(cameraRecognitionFlow,"הדפדפן/האפליקציה לא תומכים בגישה למצלמה. נסה להעלות תמונה במקום זאת.");
                settleRecognitionFlow(cameraRecognitionFlow);cameraRecognitionFlow=null;return;
            }
            // מילוי המסך לאורך — inline כדי שיעבוד גם אם app.css ישן/במטמון
            Object.assign(video.style, { width: '100%', height: 'auto', maxHeight: 'none', flex: '1 1 auto', minHeight: '0', objectFit: 'contain', background: '#000' });
            video.style.opacity = '0';
            overlay.classList.remove('hidden');
            // כפתור הפנס מוצג מיד עם שאר הכפתורים במצב "בדיקה" (מעומעם ומנוטרל) - כך שהוא לא
            // "קופץ פנימה" חצי שנייה אחרי שהמצלמה נפתחת. אם מתברר שאין פנס במכשיר - מוסתר
            // (המקום נשמר בכל מקרה עם visibility, כך ששום דבר לא זז).
            const tbOpen = document.getElementById('cameraTorchBtn');
            if (tbOpen) { tbOpen.onclick = null; tbOpen.disabled = true; tbOpen.style.opacity = '0.45'; tbOpen.style.visibility = 'visible'; tbOpen.textContent = '🔦 פנס'; }
            const gen = ++cameraOpenGen;
            // שמירת זמן: בדפדפנים פנימיים של אפליקציות (קישור שנפתח בתוך וואטסאפ וכו') בקשת הרשאת
            // המצלמה עלולה "להיתקע" בלי חלון אישור ובלי שגיאה - והמשתמש רואה מסך שחור לנצח.
            // אחרי כמה שניות מציגים הנחיה ברורה; אם המצלמה מסתדרת להיפתח (אישור איטי) - ההודעה נעלמת.
            const slowTimer = setTimeout(() => {
                errorBox.innerText = "המצלמה לא נפתחת... אם נכנסת דרך קישור בתוך וואטסאפ או אפליקציה אחרת - המצלמה חסומה שם. סגור ופתח את האפליקציה מהסמל במסך הבית או בדפדפן כרום.";
                errorBox.classList.remove('hidden');
            }, 6000);
            try {
                const s = await openPortraitStream();
                clearTimeout(slowTimer);
                if (gen !== cameraOpenGen) { try { s.getTracks().forEach(t => t.stop()); } catch (e) {} return; }   // המשתמש כבר ביטל
                errorBox.classList.add('hidden');
                errorBox.innerText = '';
                cameraStream = s;
                // זום מינימלי (אם המכשיר תומך, לפעמים זה עדשה רחבה) — כדי שלא יהיה צורך להתרחק
                try {
                    const trk = cameraStream.getVideoTracks()[0];
                    const caps = trk.getCapabilities ? trk.getCapabilities() : {};
                    if (caps.zoom && typeof caps.zoom.min === 'number') await trk.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
                } catch (e) { /* לא קריטי */ }
                // פוקוס/חשיפה/איזון לבן רציפים (כל אחד בנפרד כדי שאי-תמיכה באחד לא תבטל את האחרים) + כפתור פנס
                try {
                    const trk2 = cameraStream.getVideoTracks()[0];
                    const caps2 = trk2.getCapabilities ? trk2.getCapabilities() : {};
                    const has = (k, v) => caps2[k] && (Array.isArray(caps2[k]) ? caps2[k].includes(v) : true);
                    for (const [k, v] of [['focusMode', 'continuous'], ['exposureMode', 'continuous'], ['whiteBalanceMode', 'continuous']]) {
                        if (has(k, v)) { try { await trk2.applyConstraints({ advanced: [{ [k]: v }] }); } catch (e) { /* לא קריטי */ } }
                    }
                    setupTorchButton(trk2, caps2);
                } catch (e) { /* לא קריטי */ }
                video.onplaying = () => { video.style.opacity = '1'; };
                video.srcObject = cameraStream;
                try { await video.play(); } catch (e) { /* autoplay מטפל בזה */ }
            } catch (err) {
                clearTimeout(slowTimer);
                if (gen !== cameraOpenGen) return;   // המשתמש כבר ביטל
                errorBox.innerText = "לא ניתן לפתוח את המצלמה: " + err.message + " (ודא שהאפליקציה קיבלה הרשאת מצלמה. אם נכנסת דרך קישור בתוך וואטסאפ - פתח מהסמל במסך הבית או בכרום.)";
                errorBox.classList.remove('hidden');
            }
        };

        // כפתור הפנס מוצג מרגע פתיחת המצלמה (מעומעם ומנוטרל); כאן, אחרי זיהוי היכולות,
        // הוא הופך פעיל אם יש פנס - או מוסתר אם אין (המקום נשמר תמיד, כך שהכפתורים לא זזים).
        function setupTorchButton(trk, caps) {
            const b = document.getElementById('cameraTorchBtn');
            if (!b) return;
            b.onclick = null;
            b.disabled = false;
            b.style.opacity = '';
            b.textContent = '🔦 פנס';
            if (!caps || !caps.torch) { b.style.visibility = 'hidden'; return; }
            let on = false;
            b.onclick = async () => {
                try { on = !on; await trk.applyConstraints({ advanced: [{ torch: on }] }); b.textContent = on ? '🔦 כבה' : '🔦 פנס'; }
                catch (e) { on = false; }
            };
            b.style.visibility = 'visible';
        }

        window.closeCameraModal = function(preserveFlow=false) {
            if(!preserveFlow){const flow=cameraRecognitionFlow;cameraRecognitionFlow=null;settleRecognitionFlow(flow);}
            cameraOpenGen++;   // מבטל פתיחה שעוד ממתינה להרשאה - הזרם ייסגר כשיגיע
            const tb = document.getElementById('cameraTorchBtn'); if (tb) { tb.onclick = null; tb.disabled = false; tb.style.opacity = ''; tb.style.visibility = 'hidden'; tb.textContent = '🔦 פנס'; }
            const overlay = document.getElementById('cameraModalOverlay');
            const video = document.getElementById('cameraModalVideo');
            overlay.classList.add('hidden');
            if (cameraStream) {
                cameraStream.getTracks().forEach(t => t.stop());
                cameraStream = null;
            }
            video.srcObject = null;
            video.style.opacity = '0';
        };

        // ---- חיתוך אוטומטי של המסמך: זיהוי דף בהיר על רקע כהה + יישור פרספקטיבה ----
        // אם לא זוהה דף בביטחון — מחזיר את התמונה המקורית ללא שינוי.
        // סגירה מורפולוגית (הרחבה ואז שחיקה) על מסכה בינארית - מחברת קטעים שניתקו בקפל/צל
        function closeBinaryMask(mask, w, h, r) {
            let tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < w && mask[y * w + xx]) m = 1; } tmp[y * w + x] = m; }
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h && tmp[yy * w + x]) m = 1; } out[y * w + x] = m; }
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < w && !out[y * w + xx]) m = 0; } tmp[y * w + x] = m; }
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h && !tmp[yy * w + x]) m = 0; } out[y * w + x] = m; }
            return out;
        }

        function findDocumentQuad(rgba, w, h, thrFactor, whiteMode) {
            const n = w * h, gray = new Uint8Array(n), hist = new Array(256).fill(0);
            if (whiteMode) {
                // מפת "לבנות": הערוץ החלש ביותר. נייר לבן גבוה בכל הערוצים; רקע צבעוני (שיש בז', עץ) נמוך באחד הערוצים
                for (let i = 0, p = 0; i < n; i++, p += 4) {
                    const g = Math.min(rgba[p], rgba[p + 1], rgba[p + 2]);
                    gray[i] = g; hist[g]++;
                }
            } else {
                for (let i = 0, p = 0; i < n; i++, p += 4) {
                    const g = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000 | 0;
                    gray[i] = g; hist[g]++;
                }
            }
            // סף אוטומטי (Otsu)
            let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
            let sumB = 0, wB = 0, best = -1, thr = 127;
            for (let t = 0; t < 256; t++) {
                wB += hist[t]; if (!wB) continue;
                const wF = n - wB; if (!wF) break;
                sumB += t * hist[t];
                const mB = sumB / wB, mF = (sum - sumB) / wF;
                const between = wB * wF * (mB - mF) * (mB - mF);
                if (between > best) { best = between; thr = t; }
            }
            if (thrFactor && thrFactor !== 1) thr = Math.max(20, Math.round(thr * thrFactor));
            // הרכיב הבהיר הרציף הגדול ביותר (במצב לבנות: סגירה מחברת קטעי קבלה מקומטת שהתפצלו על קפלים)
            let binMask = null;
            if (whiteMode) {
                binMask = new Uint8Array(n);
                for (let i = 0; i < n; i++) binMask[i] = gray[i] > thr ? 1 : 0;
                binMask = closeBinaryMask(binMask, w, h, 2);
                for (let i = 0; i < n; i++) gray[i] = binMask[i] ? 255 : 0;
            }
            const label = new Int32Array(n), stack = new Int32Array(n);
            let bestLabel = 0, bestSize = 0, cur = 0;
            for (let s = 0; s < n; s++) {
                if (label[s] || gray[s] <= thr) continue;
                cur++; let sp = 0, size = 0; stack[sp++] = s; label[s] = cur;
                while (sp) {
                    const i = stack[--sp]; size++;
                    const x = i % w, y = (i - x) / w;
                    if (x > 0 && !label[i - 1] && gray[i - 1] > thr) { label[i - 1] = cur; stack[sp++] = i - 1; }
                    if (x < w - 1 && !label[i + 1] && gray[i + 1] > thr) { label[i + 1] = cur; stack[sp++] = i + 1; }
                    if (y > 0 && !label[i - w] && gray[i - w] > thr) { label[i - w] = cur; stack[sp++] = i - w; }
                    if (y < h - 1 && !label[i + w] && gray[i + w] > thr) { label[i + w] = cur; stack[sp++] = i + w; }
                }
                if (size > bestSize) { bestSize = size; bestLabel = cur; }
            }
            if (!bestLabel || bestSize < n * 0.2 || bestSize > n * 0.97) return null;
            // פינות: הנקודות הקיצוניות של הרכיב (מתאים לדף עם פרספקטיבה מתונה) + נקודות לגוף קמור
            let tl = null, br = null, tr = null, bl = null;
            let minS = Infinity, maxS = -Infinity, minD = Infinity, maxD = -Infinity;
            const rowMin = new Int32Array(h).fill(w), rowMax = new Int32Array(h).fill(-1);
            const colMin = new Int32Array(w).fill(h), colMax = new Int32Array(w).fill(-1);
            for (let i = 0; i < n; i++) {
                if (label[i] !== bestLabel) continue;
                const x = i % w, y = (i - x) / w, s = x + y, d = x - y;
                if (s < minS) { minS = s; tl = [x, y]; }
                if (s > maxS) { maxS = s; br = [x, y]; }
                if (d > maxD) { maxD = d; tr = [x, y]; }
                if (d < minD) { minD = d; bl = [x, y]; }
                if (x < rowMin[y]) rowMin[y] = x;
                if (x > rowMax[y]) rowMax[y] = x;
                if (y < colMin[x]) colMin[x] = y;
                if (y > colMax[x]) colMax[x] = y;
            }
            const polyArea = (q) => {
                let a = 0;
                for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length]; a += p[0] * r[1] - r[0] * p[1]; }
                return Math.abs(a) / 2;
            };
            // זווית בין שני קטעים (ברדיאנים, 0..π/2)
            const edgeAng = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
            const angDiff = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };

            // מלבן מינימלי (מסובב) סביב הרכיב: יציב גם למסמכים ארוכים וצרים, שבהם בחירת
            // "פינות קיצוניות" נותנת מרובע מוטה/מעוות.
            const pts = [];
            for (let y = 0; y < h; y++) if (rowMax[y] >= 0) { pts.push([rowMin[y], y]); pts.push([rowMax[y], y]); }
            for (let x = 0; x < w; x++) if (colMax[x] >= 0) { pts.push([x, colMin[x]]); pts.push([x, colMax[x]]); }
            pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
            const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
            const lo = [], up = [];
            for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
            for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
            lo.pop(); up.pop();
            const hull = lo.concat(up);
            let rect = null;
            if (hull.length >= 3) {
                let best = null;
                for (let i = 0; i < hull.length; i++) {
                    const a = hull[i], b = hull[(i + 1) % hull.length];
                    const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!len) continue;
                    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, vx = -uy, vy = ux;
                    let mnU = Infinity, mxU = -Infinity, mnV = Infinity, mxV = -Infinity;
                    for (const p of hull) {
                        const u = p[0] * ux + p[1] * uy, v = p[0] * vx + p[1] * vy;
                        if (u < mnU) mnU = u; if (u > mxU) mxU = u; if (v < mnV) mnV = v; if (v > mxV) mxV = v;
                    }
                    const ar = (mxU - mnU) * (mxV - mnV);
                    if (!best || ar < best.ar) best = { ar, ux, uy, vx, vy, mnU, mxU, mnV, mxV };
                }
                if (best) {
                    const c = (u, v) => [u * best.ux + v * best.vx, u * best.uy + v * best.vy];
                    const cs = [c(best.mnU, best.mnV), c(best.mxU, best.mnV), c(best.mxU, best.mxV), c(best.mnU, best.mxV)];
                    // סידור: שני העליונים (לפי y) -> שמאל/ימין, ואז שני התחתונים
                    const byY = cs.slice().sort((p, r) => p[1] - r[1]);
                    const top = byY.slice(0, 2).sort((p, r) => p[0] - r[0]);
                    const bot = byY.slice(2).sort((p, r) => p[0] - r[0]);
                    rect = [top[0], top[1], bot[1], bot[0]];
                }
            }

            // הרבעון "הקיצוני" מתאים לפרספקטיבה, אבל רק אם הצלעות שלו באמת מקבילות/ניצבות.
            // אחרת (בדרך כלל מסמך ארוך) - משתמשים במלבן המינימלי כדי שהתמונה לא תצא מוטה.
            let q = [tl, tr, br, bl];
            // מסמך ארוך שיוצא מגבולות הפריים (למעלה/למטה): "פינות" הרכיב הן נקודות על שפת התמונה ולא פינות הדף,
            // והמרובע שיוצא מוטה (גזירה) - הטקסט נשאר בהטייה גם אחרי היישור. במקרה כזה משתמשים במלבן המינימלי.
            const onBorder = (p) => p && (p[0] <= 1 || p[1] <= 1 || p[0] >= w - 2 || p[1] >= h - 2);
            const cornersOnBorder = [tl, tr, br, bl].filter(onBorder).length;
            const extremeOk = tl && tr && br && bl && cornersOnBorder < 2 &&
                angDiff(edgeAng(tl, tr), edgeAng(bl, br)) < 0.10 &&
                angDiff(edgeAng(tl, bl), edgeAng(tr, br)) < 0.10 &&
                Math.abs(angDiff(edgeAng(tl, tr), edgeAng(tl, bl)) - Math.PI / 2) < 0.20;
            if (!extremeOk) { if (!rect) return null; q = rect; }
            const area = polyArea(q);
            // הצורה חייבת להיראות כמו דף: הרכיב ממלא את רוב המרובע, והמרובע לא כמעט כל התמונה
            if (area < n * 0.2 || area > n * 0.97 || bestSize / area < 0.7) return null;
            return q;
        }

        function autoCropDocument(src) {
            try {
                const W = src.width, H = src.height;
                const sc = Math.min(1, 320 / Math.max(W, H));
                const w = Math.max(8, Math.round(W * sc)), h = Math.max(8, Math.round(H * sc));
                const sm = document.createElement('canvas'); sm.width = w; sm.height = h;
                const sctx = sm.getContext('2d', { willReadFrequently: true });
                sctx.drawImage(src, 0, 0, w, h);
                const imgd = sctx.getImageData(0, 0, w, h).data;
                const pArea = (q) => { let a = 0; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; a += p[0] * r[1] - r[0] * p[1]; } return Math.abs(a) / 2; };
                let quad = findDocumentQuad(imgd, w, h, 1);
                // סף מקל: מצלם עם צל/מעבר תאורה — Otsu חותך חלק מהדף. אם הסף המקל נותן מרובע תקין וגדול יותר, משתמשים בו
                const quadL = findDocumentQuad(imgd, w, h, 0.72);
                const touches = (q) => q.filter(p => p[0] <= 1 || p[1] <= 1 || p[0] >= w - 2 || p[1] >= h - 2).length;
                if (quadL && touches(quadL) < 2 && pArea(quadL) < w * h * 0.9 && (!quad || (pArea(quadL) > pArea(quad) * 1.04 && pArea(quadL) < pArea(quad) * 1.8))) quad = quadL;
                // רקע צבעוני בהיר (שיש/גרניט/עץ): בהירות רגילה לא מפרידה נייר מהרקע — מנסים מפת לבנות
                let whiteFallbackQuad = false;
                if (!quad) { quad = findDocumentQuad(imgd, w, h, 1, true); whiteFallbackQuad = !!quad; }
                if (!quad) return src;
                // מפת הלבנות עלולה "לזהות" את הרקע עצמו כדף (בד/שיש בהיר שמכסה כמעט את כל הפריים) —
                // מרובע כמעט-מלא מהמצב הזה שקול לאי-זיהוי: נשארים עם הפריים המלא בלי עיוות מיותר
                if (whiteFallbackQuad && pArea(quad) >= w * h * 0.90) return src;
                // דף קטן מדי בפריים = כנראה זיהוי שגוי; עדיף הפריים המלא מאשר חיתוך שגוי
                if (pArea(quad) < w * h * 0.35) return src;
                // הגדלה חזרה לגודל המקורי + מרווח קטן החוצה כדי לא לגזור את קצה הדף
                const cx = quad.reduce((a, p) => a + p[0], 0) / 4, cy = quad.reduce((a, p) => a + p[1], 0) / 4;
                // בלי חיתוך הפינות לגבולות התמונה: במסמך ארוך שיוצא מהפריים הפינות יכולות להיות מחוץ לתמונה,
                // וחיתוך שלהן היה מעוות את המלבן (הדגימה עצמה נחסמת לגבולות ב-warpQuad)
                const P = quad.map(p => [
                    (cx + (p[0] - cx) * 1.04) / sc,
                    (cy + (p[1] - cy) * 1.04) / sc
                ]);
                const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
                let outW = Math.round(Math.max(dist(P[0], P[1]), dist(P[3], P[2])));
                let outH = Math.round(Math.max(dist(P[0], P[3]), dist(P[1], P[2])));
                if (outW < 200 || outH < 200) return src;
                const cap = Math.min(1, 2000 / Math.max(outW, outH)); outW = Math.round(outW * cap); outH = Math.round(outH * cap);
                const out = warpQuad(src.getContext('2d').getImageData(0, 0, W, H), P, outW, outH);
                return out || src;
            } catch (e) {
                console.warn('autoCropDocument failed', e);
                return src;
            }
        }

        // העתקת מרובע (TL,TR,BR,BL) למלבן ישר, עם תיקון פרספקטיבה
        function warpQuad(img, P, outW, outH) {
            const W = img.width, H = img.height, sd = img.data;
            const [x0, y0] = P[0], [x1, y1] = P[1], [x2, y2] = P[2], [x3, y3] = P[3];
            const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
            const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
            let g = 0, hh = 0;
            if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
                const den = dx1 * dy2 - dx2 * dy1;
                if (Math.abs(den) < 1e-9) return null;
                g = (dx3 * dy2 - dx2 * dy3) / den;
                hh = (dx1 * dy3 - dx3 * dy1) / den;
            }
            const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0;
            const d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
            const out = document.createElement('canvas'); out.width = outW; out.height = outH;
            const octx = out.getContext('2d');
            const od = octx.createImageData(outW, outH), dd = od.data;
            for (let j = 0; j < outH; j++) {
                const v = j / (outH - 1);
                for (let i = 0; i < outW; i++) {
                    const u = i / (outW - 1), wd = g * u + hh * v + 1;
                    let X = (a * u + b * v + c) / wd, Y = (d * u + e * v + f) / wd;
                    X = X < 0 ? 0 : X > W - 1.001 ? W - 1.001 : X; Y = Y < 0 ? 0 : Y > H - 1.001 ? H - 1.001 : Y;
                    const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi;
                    const p00 = (yi * W + xi) * 4, p10 = p00 + 4, p01 = p00 + W * 4, p11 = p01 + 4;
                    const o = (j * outW + i) * 4;
                    for (let k = 0; k < 3; k++) {
                        dd[o + k] = (sd[p00 + k] * (1 - fx) + sd[p10 + k] * fx) * (1 - fy) + (sd[p01 + k] * (1 - fx) + sd[p11 + k] * fx) * fy;
                    }
                    dd[o + 3] = 255;
                }
            }
            octx.putImageData(od, 0, 0);
            return out;
        }

        let cameraCaptureBusy=false;
        window.capturePhotoFromCamera=async function(){if(cameraCaptureBusy||!recognitionCurrent(cameraRecognitionFlow))return;cameraCaptureBusy=true;try{return await capturePhotoOwned(cameraRecognitionFlow);}finally{cameraCaptureBusy=false;}};
        async function capturePhotoOwned(flow) {
            const video = document.getElementById('cameraModalVideo');
            const canvas = document.getElementById('cameraModalCanvas');
            if (!video.videoWidth || !video.videoHeight) {
                alert("המצלמה עדיין לא מוכנה, נסה שוב עוד רגע.");
                return;
            }
            // הצילום = כל הפריים שהמצלמה מחזירה (בלי חיתוך צדדים), בלי סיבוב.
            // כיווץ: מקסימום 2000 פיקסלים בצד הארוך, איכות 90%
            const vw = video.videoWidth, vh = video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            const blurScore = (cv) => {
                try {
                    const sc = Math.min(1, 700 / Math.max(cv.width, cv.height));
                    const w = Math.max(16, Math.round(cv.width * sc)), h = Math.max(16, Math.round(cv.height * sc));
                    const t = document.createElement('canvas'); t.width = w; t.height = h;
                    const tc = t.getContext('2d', { willReadFrequently: true }); tc.drawImage(cv, 0, 0, w, h);
                    const d = tc.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
                    for (let k = 0, p = 0; k < g.length; k++, p += 4) g[k] = d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114;
                    let sum = 0, sum2 = 0, c = 0;
                    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
                        const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
                        sum += l; sum2 += l * l; c++;
                    }
                    const m = sum / c; return sum2 / c - m * m;
                } catch (e) { return 1e9; }
            };
            const grab = async () => {
            let drawn = false;
            // ניסיון 1: תמונה סטילס ברזולוציה מלאה מהחיישן (ImageCapture.takePhoto) — כיוון נכון, בלי פסים
            try {
                const track = cameraStream && cameraStream.getVideoTracks()[0];
                if (track && typeof window.ImageCapture === 'function') {
                    const ic = new ImageCapture(track);
                    let opts = {};
                    try {
                        const pc = await ic.getPhotoCapabilities();
                        if (pc && pc.imageWidth && pc.imageHeight) opts = { imageWidth: pc.imageWidth.max, imageHeight: pc.imageHeight.max };
                    } catch (e) { /* לא קריטי */ }
                    const blob = await ic.takePhoto(opts);
                    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
                    // אם התצוגה לאורך והתמונה יצאה לרוחב (או להפך) — כנראה כיוון שגוי, נשתמש בפריים הווידאו
                    const sameOrientation = (bmp.height >= bmp.width) === (vh >= vw);
                    if (sameOrientation || vh === vw) {
                        const o = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
                        canvas.width = Math.round(bmp.width * o);
                        canvas.height = Math.round(bmp.height * o);
                        ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
                        drawn = true;
                        console.log('takePhoto OK', bmp.width + 'x' + bmp.height);
                    } else {
                        console.log('takePhoto orientation mismatch', bmp.width + 'x' + bmp.height, 'video', vw + 'x' + vh);
                    }
                    if (bmp.close) bmp.close();
                }
            } catch (e) { console.log('takePhoto failed, fallback to video frame', e); }
            // ניסיון 2 (גיבוי): הפריים מהווידאו כמו קודם
            if (!drawn) {
                const out = Math.min(1, 2000 / Math.max(vw, vh));
                canvas.width = Math.round(vw * out);
                canvas.height = Math.round(vh * out);
                ctx.drawImage(video, 0, 0, vw, vh, 0, 0, canvas.width, canvas.height);
            }
            };
            // השהיה קצרה אחרי הלחיצה כדי שהפוקוס יתייצב, ואם התמונה מטושטשת — צילום חוזר אחד ובחירת החדה יותר
            await new Promise(r => setTimeout(r, 350));
            await grab();
            try {
                const sc1 = blurScore(canvas);
                if (sc1 < 150) {
                    const keep = document.createElement('canvas'); keep.width = canvas.width; keep.height = canvas.height;
                    keep.getContext('2d').drawImage(canvas, 0, 0);
                    await new Promise(r => setTimeout(r, 700));
                    await grab();
                    const sc2 = blurScore(canvas);
                    console.log('blur scores', sc1, sc2);
                    if (sc2 < sc1) { canvas.width = keep.width; canvas.height = keep.height; canvas.getContext('2d').drawImage(keep, 0, 0); }
                }
            } catch (e) { console.log('blur check failed', e); }
            // כיווץ ודחיסה לפני שמירה (אותו כלל כמו בהעלאת קובץ): חוסך נפח בלי לפגוע בקריאות
            let scanWork = enhanceDocument(autoCropDocument(canvas));
            const [capW, capH] = capDocumentSize(scanWork.width, scanWork.height);
            if (capW !== scanWork.width || capH !== scanWork.height) {
                const fin = document.createElement('canvas'); fin.width = capW; fin.height = capH;
                const fctx = fin.getContext('2d'); fctx.imageSmoothingQuality = 'high';
                fctx.drawImage(scanWork, 0, 0, capW, capH);
                scanWork = fin;
            }
            const base64Data = scanWork.toDataURL('image/jpeg', UPLOAD_JPEG_QUALITY).split(',')[1];
            if(!recognitionCurrent(flow)||cameraRecognitionFlow!==flow)return;
            closeCameraModal(true);
            cameraPages.push(base64Data);
            const canAddPage = cameraPages.length < MAX_SCAN_PAGES - (appendingToScan ? currentScanPages.length : 0);
            // אישור (ימין) = סיום עיבוד, ביטול (שמאל) = הוסף עמוד
            const finishNow = !canAddPage || await appConfirm(`צולם עמוד ${cameraPages.length}`, { ok: 'סיום עיבוד', cancel: 'הוסף עמוד' });
            if (!finishNow) {
                await openCameraModal(cameraMode, true);
                return;
            }
            const pagesToProcess = cameraPages;
            cameraPages = [];
            try{if(appendingToScan){appendingToScan=false;await addPagesToCurrentScan(pagesToProcess,flow);}
                else await processScanPages(pagesToProcess,flow);
            }finally{settleRecognitionFlow(flow);if(cameraRecognitionFlow===flow)cameraRecognitionFlow=null;}
        };

        // ---- חשבוניות שהגיעו מהמייל (טיוטות לאישור) ----
        function importedSourceLabel(source) {
            return source === 'device' ? 'מהמכשיר' : source === 'shared' ? 'שיתוף מאפליקציה (למשל WhatsApp)' : 'מהמייל';
        }
        function needsInvoicePrint(inv) {
            if (inv.printStatus) return inv.printStatus === 'needed';
            return ['email', 'device', 'shared'].includes(inv.source);
        }
        async function queueImportedFiles(files, source) {
            if (navigator.onLine === false) throw new Error('נדרש חיבור לאינטרנט לשמירת קובץ בהמתנה.');
            let added = 0;
            for (const file of files) {
                if (!(file.type.startsWith('image/') || file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) {
                    throw new Error('אפשר להוסיף תמונות או PDF בלבד. הקובץ לא נשמר: ' + file.name);
                }
                if (file.size > 20 * 1024 * 1024) throw new Error('הקובץ גדול מ-20 MB: ' + file.name);
                const bytes = await file.arrayBuffer();
                const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map(x => x.toString(16).padStart(2, '0')).join('');
                const id = 'manual_' + hash;
                const existing = await withTimeout(getDoc(doc(inboxCol(), id)), 20000, 'בדיקת הקובץ בהמתנה');
                if (existing.exists() && existing.data().status !== 'dismissed') continue;
                const originalPath = `${RESTAURANT_ID}/invoices/inbox_${hash}.original`;
                const original = await new Promise((resolve, reject) => {
                    const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file);
                });
                // Upload must succeed before a queue entry can reference the original.
                await withTimeout(uploadString(storageRef(storage, originalPath), original, 'data_url', { contentType: file.type || 'application/pdf' }), 60000, 'שמירת קובץ המקור');
                await setDoc(doc(inboxCol(), id), {
                    status: 'pending', source, originalPath, filename: file.name,
                    mime: file.type || 'application/pdf', contentHash: hash,
                    mailDate: new Date().toISOString(), fields: {}, printStatus: 'needed'
                });
                added++;
            }
            showToast(added ? `${added} קבצים נוספו להמתנה לבדיקה` : 'הקבצים כבר קיימים בהמתנה או אושרו');
            openInboxModal();
        }
        window.queueDeviceFiles = async function(event) {
            const input = event.target;
            if (input.disabled) return;
            input.disabled = true;
            try { await queueImportedFiles(Array.from(input.files || []), 'device'); input.value = ''; }
            catch (e) { alert('לא כל הקבצים נוספו להמתנה. אפשר לנסות שוב בלי להכפיל קבצים שנקלטו.\n' + e.message); }
            finally { input.disabled = false; }
        };
        const INBOX_FILE_URL = "https://invoiceinboxfile-vngzfxix3a-uc.a.run.app";
        let inboxItems = [], inboxSeen = {}, inboxFails = {}, inboxListenerOn = false, pendingInboxItem = null, inboxDupCache = {};
        let returnToInboxAfterForm = false;   // נפתח מסמך מהמייל: בסגירת הטופס חוזרים לרשימת החשבוניות מהמייל
        function inboxCol() { return collection(db, `${RESTAURANT_ID}_inbox`); }
        function startInboxListener() {
            if (inboxListenerOn) return;
            inboxListenerOn = true;
            try {
                onSnapshot(inboxCol(), (snap) => {
                    const st = snap.docs.find(d => d.id === '_status');
                    inboxSeen = (st && st.data().seen) || {};
                    inboxFails = (st && st.data().fails) || {};
                    inboxItems = snap.docs.filter(d => d.id !== '_status').map(d => ({ id: d.id, ...d.data() }))
                        .filter(x => x.status === 'pending')
                        .sort((a, b) => String(b.mailDate || '').localeCompare(String(a.mailDate || '')));
                    renderInboxButton();
                    if (document.getElementById('inboxModal')) renderInboxModal();
                }, (e) => console.warn('inbox listener', e));
            } catch (e) { console.warn('inbox listener failed', e); }
        }
        function renderInboxButton() {
            let b = document.getElementById('inboxFab');
            const times = Object.values(inboxSeen).map(t => Date.parse(t)).filter(t => !isNaN(t));
            const stale = times.some(t => Date.now() - t > 3 * 24 * 3600 * 1000);
            if (!b) {
                b = document.createElement('button');
                b.id = 'inboxFab'; b.type = 'button';
                b.style.cssText = 'position:fixed; bottom:16px; left:16px; z-index:900; width:auto; margin:0; padding:10px 14px; border-radius:24px; background:#1877f2; color:#fff; border:none; box-shadow:0 2px 8px rgba(0,0,0,.3); font-size:0.95em; cursor:pointer;';
                b.onclick = () => openInboxModal();
                document.body.appendChild(b);
            }
            const failCount = Object.keys(inboxFails).length;
            const failTxt = failCount ? ` · ⚠️ ${failCount} נכשלו` : '';
            // בנייד: טקסט קצר כדי שהכפתור הצף לא יכסה שורות מהטבלה. הפירוט המלא (3 תיבות) נשאר בחלון הקופץ.
            const mob = window.matchMedia('(max-width: 600px)').matches;
            b.style.padding = mob ? '8px 10px' : '10px 14px';
            b.style.fontSize = mob ? '0.85em' : '0.95em';
            if (inboxItems.length) {
                b.style.background = failCount ? '#c0392b' : '#1877f2';
                b.textContent = mob
                    ? `📥 בהמתנה (${inboxItems.length})` + failTxt + (stale ? ' ⚠️' : '')
                    : `📥 חשבוניות בהמתנה (${inboxItems.length})` + failTxt + (stale ? ' ⚠️' : '');
            } else {
                const last = times.length ? new Date(Math.max(...times)) : null;
                const lastShort = last ? last.toLocaleString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '';
                b.style.background = (stale || failCount) ? '#c0392b' : '#7f8c8d';
                b.textContent = mob
                    ? '📥 אין בהמתנה' + (last ? ' · ' + lastShort : '') + failTxt + (stale ? ' ⚠️' : '')
                    : '📥 אין חשבוניות בהמתנה' + (last ? ' · בדיקה אחרונה החלה ' + lastShort : '') + failTxt + (stale ? ' ⚠️' : '');
            }
        }
        window.openInboxModal = function() {
            if (document.getElementById('inboxModal')) return;
            const m = document.createElement('div');
            m.id = 'inboxModal';
            m.style.cssText = 'position:fixed; inset:0; z-index:1000; background:rgba(0,0,0,.55); display:flex; align-items:flex-end; justify-content:center;';
            m.innerHTML = '<div id="inboxModalBox" style="background:#fff; width:100%; max-width:560px; max-height:85vh; overflow-y:auto; border-radius:14px 14px 0 0; padding:12px; direction:rtl;"></div>';
            m.addEventListener('click', (e) => { if (e.target === m) closeInboxModal(); });
            document.body.appendChild(m);
            renderInboxModal();
        };
        window.closeInboxModal = function() { const m = document.getElementById('inboxModal'); if (m) m.remove(); };
        // נקרא כשטופס האישור נסגר (שמירה או ביטול): אם הגענו מהמייל, חוזרים לרשימה במקום להיכנס מחדש
        function reopenInboxIfNeeded() {
            if (!returnToInboxAfterForm) return;
            returnToInboxAfterForm = false;
            pendingInboxItem = null;
            openInboxModal();
        }
        function inboxIsLikelyDup(it) {
            const f = it.fields || {};
            const num = String(f.invoiceNumber || '').trim();
            if (!num) return Promise.resolve(false);
            const key = it.id;
            if (key in inboxDupCache) return Promise.resolve(inboxDupCache[key]);
            return getDocs(query(getInvoicesCollection(), where("invoiceNumber", "==", num))).then(snap => {
                const amt = Number(f.amount) || 0;
                const r = snap.docs.some(d => { const x = d.data(); return Math.abs((Number(x.amount) || 0) - amt) < 0.01 || String(x.supplier || '') === String(f.supplier || ''); });
                inboxDupCache[key] = r; return r;
            }).catch(() => false);
        }
        function renderInboxModal() {
            const box = document.getElementById('inboxModalBox');
            if (!box) return;
            const fmt = (n) => (Number(n) || 0).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            let html = `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;"><b>📥 חשבוניות בהמתנה - לאישור (${inboxItems.length})</b><button type="button" onclick="closeInboxModal()" style="width:auto; margin:0; padding:4px 10px; background:#7f8c8d;">סגור</button></div>`;
            const failIds = Object.keys(inboxFails);
            if (failIds.length) {
                html += `<div style="border:1px solid #e6b0aa; background:#fdedec; border-radius:10px; padding:8px; margin-bottom:10px;">` +
                    `<b style="color:#c0392b;">⚠️ חשבוניות שלא הצלחנו להוריד (${failIds.length})</b>`;
                for (const id of failIds) {
                    const x = inboxFails[id] || {};
                    html += `<div style="border-top:1px solid #e6b0aa; margin-top:6px; padding-top:6px;">
                        <div style="font-size:0.9em;"><b>${esc(x.subject || 'מייל ללא נושא')}</b></div>
                        <div style="font-size:0.78em; color:#888; direction:ltr; text-align:right;">${esc(x.fromEmail || x.from || '')}</div>
                        <div style="font-size:0.75em; color:#888;">מקור: מהמייל ${esc(x.account || '')} · ${esc(x.mailDate || '')}</div>
                        <div style="font-size:0.85em; color:#c0392b;">ניסינו להוריד 5 פעמים ולא הצלחנו. אפשר להוריד את החשבונית ידנית מהמייל ולהעלות אותה כאן.</div>
                        <button type="button" onclick="dismissInboxFail('${esc(id)}')" style="width:auto; margin:6px 0 0; padding:4px 10px; background:#95a5a6;">התעלם</button>
                    </div>`;
                }
                html += '</div>';
            }
            if (!inboxItems.length) html += '<div style="color:#777; padding:12px;">אין חשבוניות ממתינות.</div>';
            for (const it of inboxItems) {
                const f = it.fields || {};
                const title = it.aiFailed ? '(לא זוהה - לבדיקה ידנית)'
                    : esc(f.docType === 'income' ? incomeCustomerName(f) : (f.supplier || it.filename || 'ספק לא מזוהה'));
                const kind = f.docType === 'delivery_note' ? 'תעודת משלוח' : (f.docType === 'income' ? 'חשבונית הכנסה' : 'חשבונית');
                html += `<div style="border:1px solid #ddd; border-radius:10px; padding:8px; margin-bottom:8px;">
                    <div style="display:flex; justify-content:space-between; gap:8px;"><b>${title}</b><span>${f.amount ? fmt(f.amount) + ' ₪' : ''}</span></div>
                    <div style="font-size:0.85em; color:#555;">${kind} ${esc(f.invoiceNumber || '')} ${esc(f.invoiceDate || '')}</div>
                    <div style="font-size:0.78em; color:#888; direction:ltr; text-align:right;">${esc(it.fromEmail || '')} | ${esc(it.subject || '')}</div>
                    <div style="font-size:0.75em; color:#888;">מקור: ${esc(importedSourceLabel(it.source))} ${esc(it.account || '')}</div>
                    ${inboxOpenedLine(it)}
                    <div id="inboxDup_${esc(it.id)}" style="font-size:0.85em; color:#c0392b; font-weight:bold;"></div>
                    <div style="display:flex; gap:6px; margin-top:6px;">
                        <button type="button" data-recognition-new ${recognitionBusy()||recognitionReviewOpen()?'disabled':''} onclick="openInboxItem('${esc(it.id)}')" style="margin:0; padding:6px 10px; background:#27ae60;">פתח לבדיקה ושמירה</button>
                        <button type="button" onclick="dismissInboxItem('${esc(it.id)}')" style="margin:0; padding:6px 10px; background:#95a5a6;">התעלם</button>
                    </div></div>`;
            }
            const seenTxt = Object.entries(inboxSeen).map(([k, t]) => {
                const old = Date.now() - Date.parse(t) > 3 * 24 * 3600 * 1000;
                return `<div style="font-size:0.75em; color:${old ? '#c0392b' : '#888'};">${old ? '⚠️ ' : ''}${esc(k)}: בדיקה אחרונה החלה ${esc(new Date(t).toLocaleString('he-IL'))}${old ? ' - הסריקה כנראה נעצרה' : ''}</div>`;
            }).join('');
            html += seenTxt;
            box.innerHTML = html;
            inboxItems.forEach(it => inboxIsLikelyDup(it).then(d => { const el = document.getElementById('inboxDup_' + it.id); if (el && d) el.textContent = '⚠️ ייתכן שכבר קיימת במערכת'; }));
        }
        // שורת "נפתח" בפריט המתנה: מסמנת שהקובץ כבר נפתח, עם התאריך והשעה של הפתיחה האחרונה
        function inboxOpenedLine(it) {
            if (!it.openedAt) return '';
            const d = new Date(it.openedAt);
            if (isNaN(d)) return '';
            const when = d.toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
            const times = Number(it.openCount) || 1;
            const label = times > 1 ? `👁 נפתח כבר ${times} פעמים · לאחרונה ${when}` : `👁 נפתח ${when}`;
            return `<div style="font-size:0.78em; color:#1e8449; font-weight:bold;">${esc(label)}</div>`;
        }
        window.dismissInboxItem = async function(id) {
            if (!await appConfirm("להתעלם מהמסמך הזה? הוא יוסר מהרשימה.")) return;
            try { await setDoc(doc(inboxCol(), id), { status: 'dismissed', dismissedAt: new Date().toISOString() }, { merge: true }); }
            catch (e) { alert("הפעולה נכשלה, נסה שוב."); }
        };
        window.dismissInboxFail = async function(id) {
            if (!await appConfirm('להסיר את ההתראה על ההורדה שנכשלה?')) return;
            try { await setDoc(doc(inboxCol(), '_status'), { fails: { [id]: deleteField() } }, { merge: true }); }
            catch (e) { alert('הפעולה נכשלה, נסה שוב.'); }
        };
        window.openInboxItem = async function(id){return runRecognitionFlow(false,null,flow=>openInboxItemOwned(id,flow));};
        async function openInboxItemOwned(id,flow) {
            const it = inboxItems.find(x => x.id === id);
            if (!it) return;
            try {
                let file;
                if (it.originalPath && ['device', 'shared'].includes(it.source)) {
                    const saved = await getDoc(doc(getInvoicesCollection(), it.id));
                    if (saved.exists()) {
                        await setDoc(doc(inboxCol(), it.id), { status: 'approved', approvedAt: new Date().toISOString() }, { merge: true });
                        showToast('המסמך כבר נשמר; לא נוצרה כפילות.'); return;
                    }
                    await fbAuth.authStateReady();
                    const tok = fbAuth.currentUser ? await fbAuth.currentUser.getIdToken() : '';
                    let r;
                    try {
                        const url = await getDownloadURL(storageRef(storage, it.originalPath));
                        r = await fetch(url); if (!r.ok) throw new Error('download failed');
                    } catch (e) {
                        r = await fetch(INVOICE_IMAGE_PROXY_URL + '?path=' + encodeURIComponent(it.originalPath), { headers: { Authorization: 'Bearer ' + tok } });
                    }
                    if (!r.ok) throw new Error('original unavailable');
                    file = new File([await r.blob()], it.filename || 'invoice', { type: it.mime });
                } else {
                    await fbAuth.authStateReady();
                    const tok = fbAuth.currentUser ? await fbAuth.currentUser.getIdToken() : '';
                    const r = await fetch(INBOX_FILE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ id }) });
                    const j = await r.json();
                    if (!r.ok || !j.data) throw new Error(j.error || r.status);
                    const bin = atob(j.data); const u8 = new Uint8Array(bin.length);
                    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
                    file = new File([u8], j.filename || 'invoice', { type: j.mime || 'application/octet-stream' });
                }
                if(!recognitionCurrent(flow))return;
                // סימון "נפתח" על פריט ההמתנה: נשמרים תאריך+שעה של הפתיחה האחרונה ומספר הפתיחות,
                // כדי שברשימת ההמתנה יראו אילו קבצים כבר נפתחו (גם אם לא נשמרו בסוף)
                setDoc(doc(inboxCol(), it.id), { openedAt: new Date().toISOString(), openCount: (Number(it.openCount) || 0) + 1 }, { merge: true }).catch(() => {});
                pendingInboxItem = it;
                returnToInboxAfterForm = true;
                closeInboxModal();
                window.scrollTo(0, 0);
                const _dt = it.fields && it.fields.docType;
                await handleScanFiles({ target: { files: [file] } }, _dt === 'delivery_note' ? 'delivery' : (_dt === 'income' ? 'income' : 'invoice'),flow);
            } catch (e) {
                console.warn('open inbox item failed', e);
                returnToInboxAfterForm = false;
                pendingInboxItem = null;
                openInboxModal();
                recognitionError(flow,"לא הצלחתי לפתוח את המסמך. נסה שוב.");
            }
        };
        // נקרא אחרי שמירה מוצלחת: מסמן את הפריט כטופל רק אם זה אכן המסמך שנפתח מהמייל
        function markInboxDone(savedNumber, savedAmount) {
            const it = pendingInboxItem;
            if (!it) return;
            const f = it.fields || {};
            const sameNum = String(savedNumber || '').trim() && String(savedNumber).trim() === String(f.invoiceNumber || '').trim();
            const sameAmt = Math.abs(Math.abs(Number(savedAmount) || 0) - Math.abs(Number(f.amount) || 0)) < 0.01 && (Number(f.amount) || 0) !== 0;
            // פריט שהזיהוי האוטומטי לא קרא (אין מספר וסכום): המשתמש פתח אותו במפורש לבדיקה ושמירה, לכן שמירה מוצלחת סוגרת אותו
            const noExtracted = !String(f.invoiceNumber || '').trim() && !(Number(f.amount) || 0);
            if (!it.originalPath && !sameNum && !sameAmt && !noExtracted) return;
            pendingInboxItem = null;
            setDoc(doc(inboxCol(), it.id), { status: 'approved', approvedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
        }

        function initInvoicesModule() {
            const monthInput = document.getElementById('invoiceMonthSelect');
            if (monthInput) {
                monthInput.value = getCurrentMonthKey();
                monthInput.addEventListener('change', () => {
                    customReportEdits = {};
                    loadInvoicesForMonth();
                });
            }

            const fileInput = document.getElementById('fileUploadInput');
            if (fileInput) fileInput.addEventListener('change', window.queueDeviceFiles);
            const addPageInput = document.getElementById('addPageFileInput');
            if (addPageInput) addPageInput.addEventListener('change', handleAddPageFiles);
            const supplierSelectEl = document.getElementById('invoiceSupplierSelect');
            if (supplierSelectEl) supplierSelectEl.addEventListener('change', () => refreshPriceAlerts(false));

            customersReady = initialiseCustomers().catch(e => {
                customersAvailable = false;
                renderCustomerManageList();
                showToast('⚠️ לא ניתן לטעון את רשימת הלקוחות: ' + e.message, 'err');
            });
            onSnapshot(getSettingsDoc('customers_list'), snap => {
                if (!snap.exists() || !Array.isArray(snap.data().customers)) return;
                customersList = cleanCustomerNames(snap.data().customers);
                customersAvailable = true;
                renderSupplierSelect(); renderCustomerManageList();
            }, () => {});
            const incomePayment = document.getElementById('invoicePaymentMethodInput');
            if (incomePayment) incomePayment.addEventListener('change', () => {
                if (incomePayment.value.trim() === 'הכנסה' && scanMode !== 'income') {
                    document.getElementById('docTypeSelect').value = 'income';
                    window.onDocTypeChange();
                }
            });
            startInboxListener();
            onSnapshot(getSettingsDoc("suppliers_list"), (snap) => {
                if (snap.exists() && Array.isArray(snap.data().suppliers)) {
                    suppliersList = snap.data().suppliers;
                } else {
                    suppliersList = DEFAULT_SUPPLIERS.slice();
                    setDoc(getSettingsDoc("suppliers_list"), { suppliers: suppliersList }).catch(()=>{});
                }
                renderSupplierSelect();
                renderSupplierManageList();
            });

            onSnapshot(getSettingsDoc("supplier_aliases"), (snap) => {
                const d = snap.exists() ? snap.data() : {};
                supplierAliases = { names: d.names || {}, taxIds: d.taxIds || {} };
            }, () => {});

            loadInvoicesForMonth();
        }

        // ---------------------------------------------------------------------
        // זיהוי ספק חכם: כינויים שנלמדו + ח.פ. + התאמה מקורבת של שמות
        // ---------------------------------------------------------------------
        const SUPPLIER_STOPWORDS = new Set(['בעמ','בע','מ','ltd','inc','co','חברת','חב','שיווק','סחר','הפצה','והפצה','ייצור','יבוא','ויבוא','ישראל','תעשיות','תעשייה','מסחר','בית']);

        function normSupplierName(str) {
            const base = String(str || '').toLowerCase()
                .replace(/[\u0591-\u05C7]/g, '')          // ניקוד
                .replace(/["'`׳״\u2019\u201C\u201D.,()\-_\/\\־:;]/g, ' ')
                .replace(/\s+/g, ' ').trim();
            const tokens = base.split(' ').filter(Boolean);
            const kept = tokens.filter(t => !SUPPLIER_STOPWORDS.has(t));
            return (kept.length ? kept : tokens).join(' ');
        }

        function levenshteinRatio(a, b) {
            if (a === b) return 1;
            if (!a.length || !b.length) return 0;
            const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
            for (let j = 1; j <= b.length; j++) dp[0][j] = j;
            for (let i = 1; i <= a.length; i++) {
                for (let j = 1; j <= b.length; j++) {
                    dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
                }
            }
            return 1 - dp[a.length][b.length] / Math.max(a.length, b.length);
        }

        function supplierSimilarity(a, b) {
            if (!a || !b) return 0;
            if (a === b) return 1;
            const [short, long] = a.length <= b.length ? [a, b] : [b, a];
            if (short.length >= 3 && (' ' + long + ' ').includes(' ' + short + ' ')) return 0.92;
            if (short.length >= 4 && long.includes(short)) return 0.85;
            const ta = new Set(a.split(' ')), tb = new Set(b.split(' '));
            const inter = [...ta].filter(t => tb.has(t)).length;
            const jaccard = inter / (ta.size + tb.size - inter);
            return Math.max(jaccard, levenshteinRatio(a, b));
        }

        // מחזיר שם ספק מהרשימה, או '' אם אין התאמה בטוחה
        function matchSupplier(rawName, taxId) {
            const tax = String(taxId || '').replace(/\D/g, '');
            if (tax !== OWN_BUSINESS_TAX_ID && tax.length >= 8 && supplierAliases.taxIds[tax] && suppliersList.includes(supplierAliases.taxIds[tax])) {
                return supplierAliases.taxIds[tax];
            }
            const raw = String(rawName || '').trim();
            if (!raw) return '';
            if (suppliersList.includes(raw)) return raw;
            const n = normSupplierName(raw);
            if (!n) return '';
            const learned = supplierAliases.names[n];
            if (learned && suppliersList.includes(learned)) return learned;

            const scored = suppliersList
                .map(sup => ({ sup, score: supplierSimilarity(n, normSupplierName(sup)) }))
                .sort((x, y) => y.score - x.score);
            if (!scored.length || scored[0].score < 0.78) return '';
            if (scored[1] && scored[0].score - scored[1].score < 0.08 && scored[0].score < 0.99) return '';
            return scored[0].sup;
        }

        function supplierIdValue(value) {
            const id=String(value || '').replace(/\D/g,'');
            return /^\d{9}$/.test(id) && id !== OWN_BUSINESS_TAX_ID ? id : '';
        }
        function supplierCandidateIds(parsed) {
            return [...new Set((parsed?.taxIds || []).map(t=>supplierIdValue(t?.value))
                .concat(supplierIdValue(parsed?.taxId || parsed?.businessId)).filter(Boolean))].sort();
        }
        function learningIssuerData(raw,role) {
            if(!raw || role==='income')return raw;
            return {...raw,taxId:supplierIdValue(raw.taxId),businessId:supplierIdValue(raw.businessId),
                taxIds:(raw.taxIds||[]).filter(t=>supplierIdValue(t?.value))};
        }

        // מזהי מנפיק מרובים (למשל ח.פ וגם ע.מ): מנסים כל מזהה מול מפת הכינויים.
        // שני מזהים שמצביעים לספקים שונים = קונפליקט גלוי - בלי בחירה ובלי מיזוג אוטומטי.
        // מזהה אחד תואם אינו ראיה ששאר המזהים שייכים לאותו ספק - לא לומדים אותם אוטומטית.
        function matchSupplierByIds(taxIds) {
            if (!Array.isArray(taxIds) || !taxIds.length) return { supplier: '', conflict: false };
            const hits = [...new Set(taxIds
                .map(t => { const tax = String(t && t.value || '').replace(/\D/g, ''); return tax !== OWN_BUSINESS_TAX_ID && tax.length >= 8 ? supplierAliases.taxIds[tax] : null; })
                .filter(s => s && suppliersList.includes(s)))];
            if (hits.length > 1) return { supplier: '', conflict: true, hits };
            return { supplier: hits[0] || '', conflict: false };
        }

        let initialSupplierSelection = '';
        let initialDateSelection = '';
        let initialTypeSelection = '';
        let confirmedIssuerCandidates = [];
        let correctionRawSnapshot = null;
        // Only changed, confirmed, successfully persisted supplier corrections may teach a future match.
        async function learnSupplierAlias(chosenSupplier, feedback) {
            if (!chosenSupplier || !feedback || !feedback.confirmed || feedback.role === 'income' || navigator.onLine === false) return;
            try {
                const n = normSupplierName(feedback.rawName);
                const taxes = feedback.taxConfirmed ? [...new Set((feedback.eligibleIds || []).map(supplierIdValue).filter(Boolean))] : [];
                if (!n && !taxes.length) return;
                const ref = getSettingsDoc('supplier_aliases');
                const outcome = await runTransaction(db, async tx => {
                    const snap = await tx.get(ref);
                    const old = snap.exists() ? snap.data() : {};
                    const aliases = { ...old, names: { ...(old.names || {}) }, taxIds: { ...(old.taxIds || {}) } };
                    if ((n && aliases.names[n] && aliases.names[n] !== chosenSupplier) ||
                        taxes.some(tax=>aliases.taxIds[tax] && aliases.taxIds[tax] !== chosenSupplier)) return { conflict: true };
                    let changed = false;
                    if (n && n !== normSupplierName(chosenSupplier) && aliases.names[n] !== chosenSupplier) {
                        aliases.names[n] = chosenSupplier; changed = true;
                    }
                    for(const tax of taxes) {
                        if(aliases.taxIds[tax] !== chosenSupplier) {aliases.taxIds[tax] = chosenSupplier; changed = true;}
                    }
                    if (changed) tx.set(ref, aliases);
                    return { aliases };
                });
                if (outcome.conflict) showToast('⚠️ תיקון הספק מתנגש בהתאמה קודמת. החשבונית נשמרה, אך ההתאמה הקודמת לא שונתה.', 'err');
                else supplierAliases = outcome.aliases;
            } catch (e) {
                console.warn('שמירת התאמת ספק נכשלה:', e);
                showToast('⚠️ החשבונית נשמרה, אך לא ניתן לשמור את התיקון לזיהוי הבא.', 'err');
            } finally {
                // Do not erase context if another document opened during the write.
                if (lastRecognizedSupplierRaw === feedback.rawName && lastRecognizedTaxId === feedback.rawTax) {
                    lastRecognizedSupplierRaw = ''; lastRecognizedTaxId = '';
                }
            }
        }

        async function learnCorrectionExample(raw, final, role, sourceId) {
            if(!raw || navigator.onLine===false || !globalThis.InvoiceLearning)return;
            const base=learningIssuerData(raw._learningOriginal || raw,role);
            const e=InvoiceLearning.example({raw:base,final,role,restaurant:RESTAURANT_ID,sourceId,confirmed:true});
            if(!e)return;
            e.sourceDisplay={number:document.getElementById('invoiceNumberInput').value.trim(),date:final.invoiceDate||document.getElementById('invoiceDateInput').value,kind:role==='delivery'?'תעודת משלוח':(readEffectiveInvoiceAmount()<0?'חשבונית זיכוי':'חשבונית'),source:pendingInboxItem?.source==='email'?'דואר אלקטרוני':'העלאה או צילום'};
            try {
                await runTransaction(db,async tx=>{
                    const ref=getSettingsDoc('recognition_examples');const snap=await tx.get(ref);
                    const entries=[...(snap.exists()&&snap.data().entries||[])];
                    const next=entries.filter(x=>x.id!==e.id);next.push(e);
                    tx.set(ref,{version:1,entries:next.slice(-50)});
                });
            } catch(err) {showToast('⚠️ המסמך נשמר, אך דוגמת התיקון לא נשמרה ללמידה.','err');}
        }
        window.manageRecognitionExamples=async function() {
            let examples,aliases;
            try {
                [examples,aliases]=await Promise.all([getDoc(getSettingsDoc('recognition_examples')),getDoc(getSettingsDoc('supplier_aliases'))]);
            } catch(err) {showToast('לא ניתן לטעון את השיוכים והדוגמאות. נסה שוב.','err');return;}
            const entries=examples.exists() && Array.isArray(examples.data().entries)?examples.data().entries:[];
            const mapping=aliases.exists()?aliases.data():{};
            const box=document.createElement('div');box.id='recognitionLearningPanel';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');
            box.style.cssText='position:fixed;top:5%;left:5%;right:5%;max-height:85vh;box-sizing:border-box;background:white;z-index:20000;overflow:auto;padding:16px;border:2px solid #777;border-radius:12px;';
            const h=document.createElement('h3');h.textContent='שיוכי ספקים ודוגמאות לזיהוי';box.append(h);
            const intro=document.createElement('p');intro.textContent='מוצגים רק שיוכים ודוגמאות שכבר נשמרו. שינויים בסריקה הפתוחה אינם מוצגים כאן לפני שמירה. תיקוני סכום ומספר חשבונית אינם דוגמאות לזיהוי עתידי.';intro.style.cssText='font-size:0.9em;line-height:1.5';box.append(intro);
            const close=document.createElement('button');close.type='button';close.textContent='סגור';close.onclick=()=>box.remove();box.append(close);
            const section=title=>{const h=document.createElement('h4');h.textContent=title;box.append(h);};
            const message=text=>{const p=document.createElement('p');p.textContent=text;p.style.cssText='overflow-wrap:anywhere;line-height:1.5';box.append(p);return p;};
            section('שיוכי ספקים שנשמרו');
            const names=Object.entries(mapping.names||{}),taxes=Object.entries(mapping.taxIds||{});
            if(!names.length&&!taxes.length)message('אין שיוכי ספקים שמורים להצגה.');
            for(const [name,supplier] of names)message('שם שנקרא: '+name+' ← ספק: '+supplier);
            for(const [id,supplier] of taxes) {
                const row=message('מזהה: '+id+' ← ספק: '+supplier);
                if(id===OWN_BUSINESS_TAX_ID) {row.style.color='#b42318';row.textContent+=' · זה הח״פ שלך. השיוך הישן מוצג לבדיקה בלבד ואינו משמש לזיהוי ספק בהוצאות או בתעודות משלוח. לא נמחק דבר.';}
            }
            section('דוגמאות שמורות לסוג מסמך ולתאריך');
            if(!entries.some(e=>!e.disabled))message('אין דוגמאות פעילות שמורות לסוג מסמך או לתאריך. שיוכי ספקים, אם נשמרו, מופיעים בחלק שמעל.');
            for(const e of entries.filter(e=>!e.disabled)) {
                const row=document.createElement('p');row.style.cssText='white-space:pre-line;overflow-wrap:anywhere;line-height:1.6;';row.textContent=(e.scope?.title||'')+' | מזהי מנפיק: '+(e.scope?.issuer||[]).join(', ')+'\n'+(e.corrections||[]).map(c=>(c.field==='invoiceDate'?'תאריך':'סוג מסמך')+': נקרא '+(isValidIsoDate(c.before)?fmtIsoDate(c.before):({invoice:'חשבונית',delivery_note:'תעודת משלוח'}[c.before]||c.before))+'; תוקן ל-'+(isValidIsoDate(c.after)?fmtIsoDate(c.after):({invoice:'חשבונית',delivery_note:'תעודת משלוח'}[c.after]||c.after))).join('\n')+'\nמקור: '+(e.sourceDisplay ? [e.sourceDisplay.kind,e.sourceDisplay.number,isValidIsoDate(e.sourceDisplay.date)?fmtIsoDate(e.sourceDisplay.date):'',e.sourceDisplay.source].filter(Boolean).join(' | ') : 'מסמך שנשמר קודם');
                const del=document.createElement('button');del.textContent='הפסק להשתמש בתיקון';del.onclick=async()=>{del.disabled=true;try{await window.removeRecognitionExample(e.id);row.remove();}catch(err){del.disabled=false;showToast('לא ניתן להסיר את התיקון כרגע','err');}};row.append(del);box.append(row);
            }
            document.body.append(box);
        };
        window.removeRecognitionExample=async function(id) {
            await runTransaction(db,async tx=>{const ref=getSettingsDoc('recognition_examples');const snap=await tx.get(ref);tx.set(ref,{version:1,entries:(snap.exists()&&snap.data().entries||[]).map(e=>e.id===id?{...e,disabled:true}:e)});});
        };

        // ---------------------------------------------------------------------
        // זיהוי סוג מסמך: חשבונית / תעודת משלוח
        // ---------------------------------------------------------------------
        function detectDocType(parsed) {
            if (!parsed) return { type: 'invoice', sure: false };
            const t = String(parsed.docType || parsed.documentType || '').toLowerCase();
            if (/deliver|תעוד|משלוח/.test(t)) return { type: 'delivery', sure: true };
            if (/invoice|חשבונ|credit|זיכוי|tax/.test(t)) return { type: 'invoice', sure: true };
            // גיבוי כשהשרת לא מחזיר docType: תעודות משלוח בדרך כלל בלי אמצעי תשלום ובלי מספר חשבונית מס
            const hasItems = Array.isArray(parsed.items) && parsed.items.length > 0;
            if (hasItems && !parsed.paymentMethod && !parsed.isCredit) return { type: 'delivery', sure: false };
            return { type: 'invoice', sure: false };
        }

        // ---------------------------------------------------------------------
        // כתב יד במסמך: "חסר" / "לא סופק" / תיקון כמות - מוצג להחלטה, ומה שמסומן נשמר עם המסמך
        // ---------------------------------------------------------------------
        function normalizeHandwrittenNotes(raw) {
            if (!Array.isArray(raw)) return [];
            return raw.map(n => {
                if (typeof n === 'string') n = { text: n };
                if (!n || typeof n !== 'object') return null;
                const text = String(n.text || n.note || '').trim();
                const item = String(n.item || n.name || '').trim();
                const printedQty = (n.printedQty ?? n.printed ?? '') === '' ? '' : String(n.printedQty ?? n.printed ?? '');
                const handwrittenQty = (n.handwrittenQty ?? n.corrected ?? '') === '' ? '' : String(n.handwrittenQty ?? n.corrected ?? '');
                if (!text && !item && !handwrittenQty) return null;
                let type = String(n.type || '').toLowerCase();
                if (!/missing|qty|other/.test(type)) type = handwrittenQty ? 'qty_change' : (/חסר|לא סופק|חוסר|לא הגיע/.test(text) ? 'missing' : 'other');
                return { text, type, item, printedQty, handwrittenQty, keep: true };
            }).filter(Boolean);
        }

        function describeHandwrittenNote(n) {
            const icon = n.type === 'missing' ? '❌' : (n.type === 'qty_change' ? '🔢' : '✍️');
            let line = '';
            if (n.item) line += `<b>${esc(n.item)}</b>: `;
            if (n.type === 'qty_change' && (n.printedQty || n.handwrittenQty)) {
                line += `כמות תוקנה ${esc(n.printedQty || '?')} ← ${esc(n.handwrittenQty || '?')}`;
                if (n.text) line += ` (${esc(n.text)})`;
            } else {
                line += esc(n.text || (n.type === 'missing' ? 'חסר / לא סופק' : ''));
            }
            return `${icon} ${line}`;
        }

        function renderHandwrittenBox(existingNotes) {
            const box = document.getElementById('handwrittenBox');
            const list = document.getElementById('handwrittenList');
            if (!box || !list) return;
            if (!handwrittenNotesList.length) { box.classList.add('hidden'); list.innerHTML = ''; return; }
            list.innerHTML = handwrittenNotesList.map((n, i) => `
                <label style="display:flex; gap:8px; align-items:flex-start; margin:6px 0; font-weight:normal; cursor:pointer;">
                    <input type="checkbox" style="width:auto; margin-top:4px;" ${n.keep ? 'checked' : ''} onchange="toggleHandwrittenNote(${i}, this.checked)">
                    <span>${describeHandwrittenNote(n)}</span>
                </label>`).join('');
            box.classList.remove('hidden');
        }

        window.toggleHandwrittenNote = function(i, keep) {
            if (handwrittenNotesList[i]) handwrittenNotesList[i].keep = Boolean(keep);
        };

        function keptHandwrittenNotes() {
            return handwrittenNotesList.filter(n => n.keep).map(n => ({ text: n.text, type: n.type, item: n.item, printedQty: n.printedQty, handwrittenQty: n.handwrittenQty }));
        }

        function handwrittenBadgeHtml(doc) {
            const arr = Array.isArray(doc.handwrittenNotes) ? doc.handwrittenNotes : [];
            if (!arr.length) return '';
            const tip = arr.map(n => describeHandwrittenNote(n).replace(/<[^>]+>/g, '')).join('\n');
            return `<div style="font-size:0.75em; color:#7d6608; background:#fffbea; border:1px solid #f1c40f; border-radius:6px; padding:2px 4px; margin-top:3px; text-align:right;" title="${esc(tip)}">${arr.map(n => describeHandwrittenNote(n)).join('<br>')}</div>`;
        }

        function applyDocTypeUI() {
            const tl=document.getElementById('supplierTaxLearningLabel');
            if(tl) {tl.style.display=scanMode!=='income' && confirmedIssuerCandidates.length>0?'block':'none';if(scanMode==='income'){const cb=document.getElementById('confirmSupplierTaxLearning');if(cb)cb.checked=false;}}
            const isDelivery = (scanMode === 'delivery');
            const isIncome = (scanMode === 'income');
            const typeSel = document.getElementById('docTypeSelect');
            if (typeSel) typeSel.value = isDelivery ? 'delivery' : (isIncome ? 'income' : 'invoice');
            const numberLabelEl = document.getElementById('numberLabel');
            const amountLabelEl = document.getElementById('amountLabel');
            const dateLabel = document.getElementById('invoiceDateLabel');
            const itemLabel = document.getElementById('invoiceItemsLabel');
            if (dateLabel) dateLabel.textContent = isDelivery ? 'תאריך התעודה:' : 'תאריך החשבונית:';
            if (itemLabel) itemLabel.textContent = isDelivery ? 'פריטים שזוהו בתעודה:' : 'פרטים שזוהו בחשבונית:';
            const paymentGroupEl = document.getElementById('paymentGroup');
            const supplierLabelEl = document.getElementById('supplierLabel');
            const formTitle = document.getElementById('confirmFormTitle');
            const saveBtn = document.getElementById('saveInvoiceBtn');
            if (supplierLabelEl) supplierLabelEl.innerText = isIncome ? 'לקוח:' : 'ספק:';
            if (numberLabelEl) numberLabelEl.innerText = isDelivery ? 'מספר תעודת משלוח:' : 'מספר חשבונית / אסמכתא:';
            if (amountLabelEl) amountLabelEl.innerText = isDelivery ? 'סכום התעודה (₪) - אם מופיע:' : (isIncome ? 'סכום החשבונית (₪):' : 'סכום לתשלום (₪):');
            if (paymentGroupEl) paymentGroupEl.classList.toggle('hidden', isDelivery);
            const kindName = isDelivery ? 'תעודת משלוח' : (isIncome ? 'חשבונית הכנסה' : 'חשבונית');
            if (!editingInvoiceId) {
                if (formTitle) formTitle.innerText = 'אישור ואימות ' + kindName;
                if (saveBtn) saveBtn.innerText = 'שמור ' + kindName;
            } else {
                if (formTitle) formTitle.innerText = 'עריכת ' + kindName + ' קיימת';
                if (saveBtn) saveBtn.innerText = 'עדכן ' + kindName;
            }
            updateCreditModeUI();
        }

        window.onDocTypeChange = function() {
            const v = document.getElementById('docTypeSelect').value;
            scanMode = (v === 'delivery') ? 'delivery' : (v === 'income' ? 'income' : 'invoice');
            const hint = document.getElementById('docTypeHint');
            if (hint) {
                hint.innerText = '';
                if (editingInvoiceId && editingOriginalKind && editingOriginalKind !== scanMode) {
                    hint.style.color = '#b9770e';
                    const target = scanMode === 'delivery' ? 'תעודות המשלוח' : (scanMode === 'income' ? 'הכנסות' : 'חשבוניות הספקים');
                    hint.innerText = '⚠️ בשמירה המסמך יועבר ל' + target + '.';
                }
            }
            applyDocTypeUI();
            renderSupplierSelect();
            const hintName = document.getElementById('supplierMatchHint');
            if (hintName) hintName.innerText = scanMode === 'income' ? 'בחר לקוח מרשימת הלקוחות. מזהי המנפיק אינם מזהי לקוח.' : '';
            refreshPriceAlerts(false);
        };

        function renderSupplierSelect() {
            const sel = document.getElementById('invoiceSupplierSelect');
            if (!sel) return;
            const prevVal = sel.value;
            const income = scanMode === 'income';
            const names = income ? customersList : suppliersList;
            sel.innerHTML = `<option value="">-- בחר ${income ? 'לקוח' : 'ספק'} --</option>`
                + names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')
                + `<option value="__other__">אחר / לא ברשימה...</option>`;
            // Preserve existing historical names while editing; never add them to the other role's list.
            const legacy = income && editingInvoiceId ? monthlyIncome.find(r => r.id === editingInvoiceId) : null;
            const legacyName = legacy ? incomeCustomerName(legacy) : '';
            if (prevVal && !names.includes(prevVal) && prevVal === legacyName && prevVal !== '-') {
                const option = document.createElement('option'); option.value = prevVal; option.textContent = prevVal;
                sel.appendChild(option);
            }
            if (prevVal && (names.includes(prevVal) || prevVal === legacyName)) sel.value = prevVal;
        }

        window.renderSupplierManageList = renderSupplierManageList;   // נדרש כדי ש-oninput בשדה החיפוש יראה את הפונקציה (הקוד הוא module)
        function renderSupplierManageList() {
            const container = document.getElementById('supplierListManage');
            if (!container) return;
            const filterEl = document.getElementById('supplierFilterInput');
            const q = filterEl ? (filterEl.value || '').trim() : '';
            const ql = q.toLowerCase();
            const shown = q ? suppliersList.filter(s => s.toLowerCase().includes(ql)) : suppliersList;
            if (shown.length === 0) {
                container.innerHTML = '<p style="color:#888; font-size:0.85em;">' + (suppliersList.length ? 'לא נמצא ספק.' : 'אין ספקים ברשימה.') + '</p>';
                return;
            }
            container.innerHTML = shown.map(s => `
                <div class="supplier-manage-item">
                    <span>${esc(s)}</span>
                    <span>
                        <button class="edit-btn" title="שנה שם" data-name="${esc(s)}" onclick="editSupplierName(this.dataset.name)">✏️</button>
                        <button class="delete-btn" title="הסר" data-name="${esc(s)}" onclick="removeSupplierFromList(this.dataset.name)">🗑️</button>
                    </span>
                </div>`).join('');
        }

        // ספק שנקרא מהמסמך ואינו ברשימה: שואלים אם להוסיף אותו ולבחור בו (אפשר לתקן את השם לפני ההוספה)
        async function offerAddNewSupplier(rawName) {
            const raw = String(rawName || '').trim();
            if (!raw || scanMode === 'income') return;
            const name = await appPrompt('ספק חדש שלא ברשימה.\nלהוסיף אותו ולבחור בו? אפשר לתקן את השם:', raw, { ok: 'הוסף ובחר', cancel: 'לא, אבחר ידנית' });
            if (name === null) return;
            const clean = name.trim();
            if (!clean) return;
            if (lastRecognizedSupplierRaw !== raw) return;   // בינתיים נפתח מסמך אחר - לא נוגעים
            if (!suppliersList.includes(clean)) {
                suppliersList.push(clean);
                try { await ackOrQueue(setDoc(getSettingsDoc("suppliers_list"), { suppliers: suppliersList }), 8000, "רשימת ספקים"); }
                catch (e) { alert("שגיאה בהוספת הספק."); return; }
            }
            renderSupplierSelect();
            const sel = document.getElementById('invoiceSupplierSelect');
            if (sel) sel.value = clean;
            const hint = document.getElementById('supplierMatchHint');
            if (hint) { hint.style.color = '#16a085'; hint.innerText = '✓ הספק נוסף לרשימה ונבחר'; }
        }

        window.addSupplierToList = async function() {
            const input = document.getElementById('newSupplierNameInput');
            const name = (input.value || '').trim();
            if (!name) { alert("אנא הכנס שם ספק."); return; }
            if (suppliersList.includes(name)) { alert("הספק כבר קיים ברשימה."); return; }
            suppliersList.push(name);
            try {
                await setDoc(getSettingsDoc("suppliers_list"), { suppliers: suppliersList });
                input.value = '';
            } catch(e) { alert("שגיאה בהוספת הספק."); }
        };

        window.removeSupplierFromList = async function(name) {
            if (!await appConfirm(`להסיר את "${name}" מרשימת הספקים?`)) return;
            suppliersList = suppliersList.filter(s => s !== name);
            try {
                await setDoc(getSettingsDoc("suppliers_list"), { suppliers: suppliersList });
            } catch(e) { alert("שגיאה בהסרת הספק."); }
        };

        // שינוי שם ספק: מעדכן את שם הספק ברשימת הספקים, וגם בכל החשבוניות הקיימות (בכל החודשים)
        // ששמורות תחת השם הישן - כדי שדוחות/סיכומים לא "יתפצלו" בין השם הישן לחדש.
        window.editSupplierName = async function(oldName) {
            const newNameRaw = await appPrompt("שם חדש לספק:", oldName);
            if (newNameRaw === null) return; // בוטל
            const newName = newNameRaw.trim();
            if (!newName) { alert("שם הספק לא יכול להיות ריק."); return; }
            if (newName === oldName) return;
            if (suppliersList.includes(newName)) {
                alert(`הספק "${newName}" כבר קיים ברשימה. אפשר למחוק את "${oldName}" בנפרד אם רוצים לאחד ביניהם.`);
                return;
            }

            const idx = suppliersList.indexOf(oldName);
            const updatedList = suppliersList.slice();
            if (idx !== -1) updatedList[idx] = newName; else updatedList.push(newName);

            try {
                await setDoc(getSettingsDoc("suppliers_list"), { suppliers: updatedList });
                suppliersList = updatedList;
                renderSupplierSelect();
                renderSupplierManageList();
            } catch(e) {
                alert("שגיאה בשמירת שם הספק החדש.");
                return;
            }

            // עדכון כל החשבוניות הקיימות (בכל החודשים) שמשויכות לשם הישן
            try {
                const q = query(getInvoicesCollection(), where("supplier", "==", oldName));
                const snap = await getDocs(q);
                if (!snap.empty) {
                    const batch = writeBatch(db);
                    snap.forEach(d => { if (d.data().docType !== 'income') batch.update(d.ref, { supplier: newName }); });
                    await batch.commit();
                }
                try { await renamePriceBookSupplier(oldName, newName); } catch (e) { console.warn("עדכון מחירון לשם הספק החדש נכשל:", e); }
                loadInvoicesForMonth();
            } catch(e) {
                alert(`שם הספק עודכן ברשימה, אך עדכון החשבוניות הקיימות נכשל: ${e && e.message ? e.message : 'שגיאה לא ידועה'}\nניתן לנסות שוב מאוחר יותר.`);
            }
        };


        // =====================================================================
        // מחירון פריטים והתראות עליית מחיר
        // לכל ספק+פריט נשמר מחיר ליחידה אחרון (ב-Firestore, באוסף ההגדרות של העסק).
        // מחיר ליחידה = מחיר השורה / כמות (בחשבוניות it.price הוא סכום השורה).
        // =====================================================================
        function getSettingsCollection() { return collection(db, `${RESTAURANT_ID}_settings`); }
        const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

        async function sha256Hex(str) {
            const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
            return bytesToHex(buf);
        }

        // מפתח השוואה לשם פריט: אותיות קטנות, בלי סימני פיסוק, מילים ממוינות (כך שסדר מילים שונה לא ישבור התאמה)
        function normalizeItemKey(name) {
            return String(name || '').toLowerCase()
                .replace(/["'`׳״.,()\-–_/\\*:;]/g, ' ')
                .replace(/\s+/g, ' ').trim()
                .split(' ').filter(Boolean).sort().join(' ');
        }

        function itemUnitPrice(it) {
            const explicit = Number(it && it.unitPrice);
            if (explicit > 0) return explicit;
            const price = Math.abs(Number(it && it.price) || 0);
            const qty = Math.abs(Number(it && it.quantity)) || 1;
            return price / qty;
        }

        async function loadPriceBook(supplier) {
            if (priceBookCache[supplier]) return priceBookCache[supplier];
            const snap = await getDocs(query(getSettingsCollection(), where('supplier', '==', supplier)));
            const map = {};
            snap.forEach(d => {
                if (!d.id.startsWith('price_book_')) return;
                const x = d.data();
                if (x && x.key) map[x.key] = x;
            });
            priceBookCache[supplier] = map;
            return map;
        }

        // משווה את פריטי המסמך למחיר האחרון הידוע מאותו ספק. מחזיר { ups, downs }.
        async function computePriceChanges(supplier, items, docDate) {
            const ups = [], downs = [];
            if (!supplier || !Array.isArray(items) || items.length === 0) return { ups, downs };
            const book = await loadPriceBook(supplier);
            items.forEach(it => {
                const key = normalizeItemKey(it.name);
                const unit = itemUnitPrice(it);
                if (!key || !(unit > 0)) return;
                const prev = book[key];
                if (!prev || !(prev.unitPrice > 0)) return;
                // מסמך ישן שנסרק באיחור - לא משווים למחיר שנרשם בתאריך מאוחר יותר
                if (docDate && prev.date && prev.date > docDate) return;
                const diff = unit - prev.unitPrice;
                const pct = (diff / prev.unitPrice) * 100;
                if (Math.abs(diff) < 0.01 || Math.abs(pct) < PRICE_ALERT_MIN_PERCENT) return;
                const rec = {
                    name: String(it.name || ''),
                    oldPrice: round2(prev.unitPrice),
                    newPrice: round2(unit),
                    pct: Math.round(pct * 10) / 10,
                    prevDate: prev.date || ''
                };
                (diff > 0 ? ups : downs).push(rec);
            });
            return { ups, downs };
        }

        // מעדכן את המחירון בעקבות מסמך שנשמר (חשבונית או תעודת משלוח)
        async function updatePriceBook(supplier, items, docDate, source) {
            if (!supplier || !Array.isArray(items) || items.length === 0) return;
            const book = await loadPriceBook(supplier);
            const date = docDate || new Date().toISOString().slice(0, 10);
            const latest = {};
            items.forEach(it => {
                const key = normalizeItemKey(it.name);
                const unit = itemUnitPrice(it);
                if (key && unit > 0) latest[key] = { name: String(it.name || ''), unit: round2(unit) };
            });
            const batch = writeBatch(db);
            let n = 0;
            for (const key of Object.keys(latest)) {
                const prev = book[key];
                if (prev && prev.date && prev.date > date) continue; // כבר קיים מחיר חדש יותר
                const { name, unit } = latest[key];
                const history = Array.isArray(prev && prev.history) ? prev.history.slice() : [];
                if (!prev || round2(prev.unitPrice) !== unit) history.push({ d: date, p: unit });
                const rec = { supplier, name, key, unitPrice: unit, date, source: source || '', history: history.slice(-10), updatedAt: Date.now() };
                const id = 'price_book_' + await sha256Hex(supplier + '|' + key);
                batch.set(doc(getSettingsCollection(), id), rec);
                book[key] = rec;
                n++;
            }
            if (n > 0) await ackOrQueue(batch.commit(), 10000, "מחירון");
        }

        async function renamePriceBookSupplier(oldName, newName) {
            const snap = await getDocs(query(getSettingsCollection(), where('supplier', '==', oldName)));
            delete priceBookCache[oldName];
            delete priceBookCache[newName];
            // יצירת הרשומה החדשה ומחיקת הישנה נכתבות יחד באותו batch, כך שכשל באמצע לא משאיר מחירון חצוי
            const ops = [];
            for (const d of snap.docs) {
                if (!d.id.startsWith('price_book_')) continue;
                const x = d.data();
                if (!x.key) continue;
                const newId = 'price_book_' + await sha256Hex(newName + '|' + x.key);
                ops.push({ ref: doc(getSettingsCollection(), newId), data: { ...x, supplier: newName }, oldRef: d.ref });
            }
            const PER_BATCH = 200;   // כל רשומה = 2 פעולות, והמגבלה ב-Firestore היא 500 פעולות ל-batch
            for (let i = 0; i < ops.length; i += PER_BATCH) {
                const batch = writeBatch(db);
                ops.slice(i, i + PER_BATCH).forEach(o => { batch.set(o.ref, o.data); batch.delete(o.oldRef); });
                await batch.commit();
            }
        }

        // מציג בטופס האישור את שינויי המחיר של המסמך הנוכחי (לפני שמירה)
        async function refreshPriceAlerts(announce) {
            const box = document.getElementById('priceAlertBox');
            if (!box) return;
            currentPriceChanges = { ups: [], downs: [] };
            box.classList.add('hidden');
            if (scanMode === 'income' || editingInvoiceId) return; // הכנסות ועריכה אינן מחירון ספקים - לא בודקים מחדש
            const supplierEl = document.getElementById('invoiceSupplierSelect');
            const supplier = supplierEl ? supplierEl.value : '';
            if (!supplier || supplier === '__other__' || recognizedItemsList.length === 0) return;
            const amount = readEffectiveInvoiceAmount();
            if (amount < 0 || (scanMode === 'delivery' && isCreditModeOn())) return; // זיכוי/החזרה
            const date = (document.getElementById('invoiceDateInput').value || '').trim();

            let res;
            try {
                res = await computePriceChanges(supplier, recognizedItemsList, date);
            } catch (e) {
                console.warn("בדיקת שינויי מחיר נכשלה:", e);
                return;
            }
            if (supplierEl.value !== supplier || (scanMode === 'delivery' && (isCreditModeOn() || readEffectiveInvoiceAmount() < 0))) return;
            currentPriceChanges = res;
            if (res.ups.length === 0 && res.downs.length === 0) return;

            const fmtDate = d => d ? ' <span style="opacity:0.75; font-size:0.9em;">(מחיר קודם מ-' + esc(d.split('-').reverse().join('/')) + ')</span>' : '';
            let html = '';
            if (res.ups.length) {
                html += `<div style="font-weight:bold; margin-bottom:4px;">📈 עלייה במחיר ליחידה לעומת הרכישה הקודמת (${res.ups.length} פריטים):</div>`
                    + res.ups.map(u => `<div>• <b>${esc(u.name)}</b>: ${u.oldPrice.toFixed(2)} ← <b>${u.newPrice.toFixed(2)} ₪</b> (+${u.pct}%)${fmtDate(u.prevDate)}</div>`).join('');
            }
            if (res.downs.length) {
                html += `<div style="font-weight:bold; margin:${res.ups.length ? '8px' : '0'} 0 4px 0; color:#1e7e34;">📉 ירידה במחיר (${res.downs.length} פריטים):</div>`
                    + res.downs.map(u => `<div style="color:#1e7e34;">• <b>${esc(u.name)}</b>: ${u.oldPrice.toFixed(2)} ← <b>${u.newPrice.toFixed(2)} ₪</b> (${u.pct}%)${fmtDate(u.prevDate)}</div>`).join('');
            }
            box.style.background = res.ups.length ? '#fdecea' : '#eaf7ee';
            box.style.border = res.ups.length ? '1px solid #f5c6cb' : '1px solid #c3e6cb';
            box.style.color = res.ups.length ? '#842029' : '#1e7e34';
            box.innerHTML = html;
            box.classList.remove('hidden');

            if (announce && res.ups.length) {
                alert(`📈 שים לב: עלייה במחיר ב-${res.ups.length} פריטים אצל ${supplier}!\n(הפירוט מופיע בטופס)`);
            }
        }

        // כרטיס "שינויי מחיר החודש" - מקבץ את ההתראות ששמורות על חשבוניות ותעודות החודש
        function renderPriceAlertsCard() {
            const card = document.getElementById('priceAlertsCard');
            const list = document.getElementById('priceAlertsList');
            if (!card || !list) return;
            const rows = [];
            const collect = (docs, label) => docs.forEach(d => (Array.isArray(d.priceAlerts) ? d.priceAlerts : []).forEach(a => {
                rows.push({ ...a, supplier: d.supplier, label, docNo: d.invoiceNumber || '' });
            }));
            collect(monthlyInvoices, 'חשבונית');
            collect(monthlyNotes, 'תעודה');
            if (rows.length === 0) { card.classList.add('hidden'); list.innerHTML = ''; return; }
            rows.sort((a, b) => (b.pct || 0) - (a.pct || 0));
            const alertsTitle = card.querySelector('h3');
            if (alertsTitle) alertsTitle.textContent = `📈 שינויי מחיר החודש (${rows.length})`;   // המספר נראה גם כשהכרטיס מקופל
            list.innerHTML = `<table>
                <thead><tr><th>ספק</th><th>פריט</th><th>מחיר קודם</th><th>מחיר חדש</th><th>שינוי</th><th>מקור</th></tr></thead>
                <tbody>${rows.map(r => `<tr>
                    <td>${esc(r.supplier)}</td>
                    <td>${esc(r.name)}</td>
                    <td>${Number(r.oldPrice).toFixed(2)} ₪</td>
                    <td style="font-weight:bold;">${Number(r.newPrice).toFixed(2)} ₪</td>
                    <td style="color:#d9534f; font-weight:bold;">+${esc(r.pct)}%</td>
                    <td>${esc(r.label)}${r.docNo ? ' ' + esc(r.docNo) : ''}</td>
                </tr>`).join('')}</tbody>
            </table>`;
            card.classList.remove('hidden');
        }

        // =====================================================================
        // תעודות משלוח: שמירה, רשימה והתאמה לחשבונית מרכזת
        // תעודות נשמרות באותו אוסף של החשבוניות עם docType = 'delivery_note'
        // (השדה invoiceNumber משמש כמספר התעודה) ולכן לא נכללות בסיכומי החשבוניות והדוחות.
        // =====================================================================
        async function saveDeliveryNoteEntry() {
            const saveBtn = document.getElementById('saveInvoiceBtn');
            const supplierSel = document.getElementById('invoiceSupplierSelect');
            let supplier = supplierSel.value;
            if (!supplier) { alert("אנא בחר ספק."); return; }
            if (supplier === '__other__') {
                const custom = await appPrompt("הקלד את שם הספק:");
                if (!custom || !custom.trim()) { alert("אנא הכנס שם ספק."); return; }
                supplier = custom.trim();
                if (!suppliersList.includes(supplier)) {
                    suppliersList.push(supplier);
                    try { await ackOrQueue(setDoc(getSettingsDoc("suppliers_list"), { suppliers: suppliersList }), 8000, "רשימת ספקים"); } catch(e){ console.warn("שמירת רשימת ספקים נכשלה:", e); showToast("⚠️ שמירת רשימת הספקים נכשלה - נסה שוב.", "err"); }
                }
            }
            const supplierFeedback = {rawName:lastRecognizedSupplierRaw,rawTax:lastRecognizedTaxId,role:'delivery',taxConfirmed:Boolean(document.getElementById('confirmSupplierTaxLearning')?.checked),eligibleIds:confirmedIssuerCandidates.slice(),confirmed:supplier !== initialSupplierSelection || Boolean(document.getElementById('confirmSupplierTaxLearning')?.checked)};
            const learningRawAtSave=document.getElementById('confirmSupplierTaxLearning')?.checked ? correctionRawSnapshot : null;
            const learningTypeChanged=document.getElementById('docTypeSelect')?.value !== initialTypeSelection;
            const learningDateChanged=document.getElementById('invoiceDateInput').value !== initialDateSelection;
            const scanMetaAtSave = currentScanMeta ? {...currentScanMeta,userChanged:document.getElementById('invoiceDateInput').value !== initialDateSelection} : null;

            const noteNumber = document.getElementById('invoiceNumberInput').value.trim();
            const noteDate = (document.getElementById('invoiceDateInput').value || '').trim();
            const notes = document.getElementById('invoiceNotesInput').value.trim();
            const items = recognizedItemsList;

            const returnMode = isCreditModeOn();
            let amount = readEffectiveInvoiceAmount();
            if (!Number.isFinite(amount) && document.getElementById('invoiceAmountInput').value.trim()) return warnInvalidInvoiceAmount();
            if (isNaN(amount)) {
                const sum = items.reduce((t, it) => t + (Number(it.price) || 0), 0);
                amount = !returnMode && sum > 0 ? round2(sum) : 0;
                if (amount === 0 && !await appConfirm(returnMode
                    ? 'לשמור החזרה ללא סכום? הכמויות יקוזזו לפי הפריטים שנקלטו, בלי קיזוז כספי בסכום התעודות.'
                    : 'לא הוזן סכום לתעודה ולא זוהו מחירי פריטים.\nלשמור תעודה ללא סכום? (היא לא תיכלל בסכום ההתאמה לחשבונית)')) return;
            }
            const deliveryReturn = returnMode || amount < 0;

            const selectedMonth = getSelectedInvoiceMonth();
            const monthKey = noteDate ? noteDate.slice(0, 7) : selectedMonth;
            const isUpdate = Boolean(editingInvoiceId);

            if (noteDate && monthKey !== selectedMonth) {
                const [dy, dm, dd] = noteDate.split('-');
                const [my, mm] = monthKey.split('-');
                if (!await appConfirm(`תאריך התעודה הוא ${dd}/${dm}/${dy}, ולכן היא תישמר בחודש ${mm}/${my} (ולא בחודש שמוצג עכשיו).\nלהמשיך?`)) return;
            }

            if (!isUpdate && noteNumber) {
                let compareList = monthlyNotes;
                if (monthKey !== selectedMonth) {
                    try {
                        const snapCmp = await getDocs(query(getInvoicesCollection(), where("monthKey", "==", monthKey)));
                        compareList = snapCmp.docs.map(d => d.data()).filter(x => x.docType === 'delivery_note');
                    } catch (e) { compareList = []; }
                }
                const dup = compareList.some(n => n.supplier === supplier && String(n.invoiceNumber || '').trim() === noteNumber);
                if (dup && !await appConfirm(`⚠️ תעודה מספר ${noteNumber} של ${supplier} כבר קיימת במערכת.\nלשמור בכל זאת?`)) return;
            }

            if (saveBtn) { saveBtn.disabled = true; saveBtn.innerText = "שומר..."; }

            try {
                await scanPreviewPromise;   // ממתין שהתמונה תתאים לעמודים שסומנו
                applySplitSaveIdentity(noteNumber, supplier, 'delivery');
                const noteId = docIdForSave();
                const data = { id: noteId, docType: 'delivery_note', supplier, invoiceNumber: noteNumber, invoiceDate: noteDate, amount, notes, monthKey, items, deliveryReturn, handwrittenNotes: keptHandwrittenNotes() };
                if (pendingInboxItem) data.source = pendingInboxItem.source || 'email';
                const printInput = document.getElementById('invoicePrintStatus');
                if (printInput) data.printStatus = printInput.value;
                if (!isUpdate) {
                    data.createdAt = Date.now();
                    if (recognizedImageBase64) data.pageCount = recognizedPageCount;
                    if (!deliveryReturn) {
                        try { data.priceAlerts = (await computePriceChanges(supplier, items, noteDate)).ups; } catch (e) { /* לא קריטי */ }
                    }
                } else {
                    data.updatedAt = Date.now();
                    if (deliveryReturn) data.priceAlerts = deleteField();
                }

                if (recognizedImageBase64) {
                    const imgToUpload = recognizedImageBase64;
                    (async () => {
                        try {
                            const imgRef = storageRef(storage, `${RESTAURANT_ID}/invoices/dn_${noteId}.jpg`);
                            await withTimeout(uploadString(imgRef, imgToUpload, 'data_url'), 30000, "העלאת תמונה");
                            const imageUrl = await withTimeout(getDownloadURL(imgRef), 15000, "קבלת קישור לתמונה");
                            await setDoc(doc(getInvoicesCollection(), noteId), { imageUrl }, { merge: true });
                            if (getSelectedInvoiceMonth() === monthKey) loadInvoicesForMonth();
                        } catch (imgErr) {
                            console.warn("שמירת תמונת התעודה נכשלה, התעודה נשמרה בלי תמונה:", imgErr);
                        }
                    })();
                }

                if(splitScanState)splitScanState.savedAllSelected=selectedScanPages.every(x=>x!==false);
                const splitSave = (splitScanState && pendingInboxItem)
                    ? { item: pendingInboxItem, group: splitScanState.groups[splitScanState.idx] } : null;
                if (splitSave) {
                    const ownersWrite = splitOwnershipWrite(splitSave.item, splitSave.group, noteId, { number: noteNumber, supplier, kind: 'תעודת משלוח' });
                    const batch = writeBatch(db);
                    batch.set(doc(getInvoicesCollection(), noteId), data, { merge: true });
                    batch.set(doc(inboxCol(), splitSave.item.id), ownersWrite, { merge: true });
                    await ackOrQueue(batch.commit(), 20000, "שמירת התעודה");
                    splitSave.item.splitOwners = ownersWrite.splitOwners;
                    splitSave.item.splitOwnersMeta = ownersWrite.splitOwnersMeta;
                    splitSave.item.splitSkipped = ownersWrite.splitSkipped;
                } else {
                    await ackOrQueue(setDoc(doc(getInvoicesCollection(), noteId), data, { merge: true }), 20000, "שמירת התעודה");
                }
                rememberStandaloneSplitSave(noteId,{number:noteNumber,supplier,kind:'תעודת משלוח'});
                if (navigator.onLine !== false) await learnSupplierAlias(supplier, supplierFeedback);
                await learnCorrectionExample(learningRawAtSave,{docType:learningTypeChanged?'delivery_note':'',invoiceDate:learningDateChanged?noteDate:''},'delivery',noteId);
                if (!isUpdate && !deliveryReturn) {
                    try { await updatePriceBook(supplier, items, noteDate, 'delivery_note'); } catch (e) { console.warn("עדכון מחירון נכשל:", e); }
                }

                const moreSplitDocs = Boolean(splitScanState);
                // בפיצול, פריט ההמתנה נסגר רק כשכל עמוד מקור בקובץ נשמר - לא סתם בסוף הסדרה
                if (!moreSplitDocs) {
                    if (!splitScanState || splitAllPagesAccounted(pendingInboxItem, splitScanState)) {
                        try { markInboxDone(noteNumber, amount); } catch (e) {}
                    } else {
                        showToast('עמודים ' + splitUnaccountedPages(pendingInboxItem, splitScanState).join(', ') + ' עוד לא נשמרו - הפריט נשאר בתור ההמתנה.', 'err');
                    }
                }
                document.getElementById('invoiceConfirmForm').classList.add('hidden'); window.scrollTo(0, 0);
                if (!moreSplitDocs) { reopenInboxIfNeeded(); splitScanState = null; }
                recognizedImageBase64 = null;
                recognizedItemsList = [];
                recognizedChargesList = []; recognizedTaxIds = []; recognizedSubtotalBeforeVat = null; recognizedVatAmount = null;
                handwrittenNotesList = [];
                editingInvoiceId = null;
                editCropInvoice = null;
                pendingNewDocId = null;
                scanMode = 'invoice';
                if (!isUpdate) learnDateChoice(supplier, noteDate, scanMetaAtSave);
                alert((isUpdate ? ((editingOriginalKind === 'invoice' || editingOriginalKind === 'income') ? "המסמך הומר לתעודת משלוח בהצלחה!" : "התעודה עודכנה בהצלחה!") : "התעודה נשמרה בהצלחה!") + (moreSplitDocs ? '\nממשיכים בבדיקת המסמכים.' : ''));
                if (monthKey !== selectedMonth) {
                    const monthEl = document.getElementById('invoiceMonthSelect');
                    if (monthEl) monthEl.value = monthKey;
                    customReportEdits = {};
                }
                loadInvoicesForMonth();
                if (moreSplitDocs) { await advanceSplitReview('saved'); }
                return true;
            } catch (e) {
                alert("שגיאה בשמירת התעודה: " + (e && e.message ? e.message : "שגיאה לא ידועה") + "\nניתן לנסות שוב.");
            } finally {
                if (saveBtn) { saveBtn.disabled = false; saveBtn.innerText = isUpdate ? "עדכן תעודה" : "שמור תעודה"; }
            }
        }

        window.editDeliveryNote = function(noteId) {
            const n = monthlyNotes.find(x => x.id === noteId);
            if (!n) return;
            scanMode = 'delivery';
            recognizedImageBase64 = null;
            openInvoiceConfirmForm(null, n);
        };

        window.deleteDeliveryNote = async function(noteId) {
            if (!await appConfirm("למחוק את תעודת המשלוח הזו?")) return;
            try {
                const n = monthlyNotes.find(x => x.id === noteId);
                await ackOrQueue(deleteDoc(doc(getInvoicesCollection(), noteId)), 15000, "מחיקה");
                if (n && n.imageUrl) {
                    for (const path of [`dn_${noteId}.jpg`, `${noteId}.jpg`]) { try { await deleteObject(storageRef(storage, `${RESTAURANT_ID}/invoices/${path}`)); } catch(e) { /* לא קריטי */ } }
                }
                loadInvoicesForMonth();
            } catch(e) { alert("שגיאה במחיקת התעודה."); }
        };

        function renderDeliveryNotes() {
            const tbody = document.getElementById('deliveryNotesTableBody');
            if (!tbody) return;
            const notes = monthlyNotes.slice().sort((a, b) =>
                (a.supplier || '').localeCompare(b.supplier || '', 'he') ||
                String(a.invoiceDate || '').localeCompare(String(b.invoiceDate || '')));

            if (notes.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" style="color:#888;">אין תעודות משלוח לחודש זה.</td></tr>';
            } else {
                tbody.innerHTML = notes.map(n => {
                    const amt = Number(n.amount) || 0;
                    const itemsCount = Array.isArray(n.items) ? n.items.length : 0;
                    const isReturn = isDeliveryReturn(n);
                    return `
                        <tr class="${isReturn ? 'credit-row' : ''}">
                            <td>${esc(n.supplier)}</td>
                            <td>${esc(n.invoiceNumber || '-')}${n.invoiceDate ? `<br><span style="font-size:0.8em; color:#777;">${esc(n.invoiceDate.split('-').reverse().join('/'))}</span>` : ''}</td>
                            <td class="${isReturn ? 'credit-badge' : ''}">${amt !== 0 ? `<bdi dir="ltr">${amt.toFixed(2)}</bdi> ₪` : '-'}${isReturn ? '<br><small>זיכוי / החזרה</small>' : ''}</td>
                            <td>${itemsCount > 0 ? itemsCount + ' פריטים' : '-'}${handwrittenBadgeHtml(n)}</td>
                            <td style="white-space:nowrap;">
                                ${n.imageUrl ? `<button class="view-img-btn" data-url="${esc(n.imageUrl)}" onclick="openImageViewer(this.dataset.url)">📷 תמונה</button>` : ''}
                                <button class="edit-btn" data-id="${esc(n.id)}" onclick="editDeliveryNote(this.dataset.id)">ערוך</button>
                                <button class="delete-btn" data-id="${esc(n.id)}" onclick="deleteDeliveryNote(this.dataset.id)">מחק</button>
                            </td>
                        </tr>`;
                }).join('');
            }

            const sel = document.getElementById('deliveryMatchSupplier');
            if (sel) {
                const prev = sel.value;
                const supps = [...new Set(notes.map(n => n.supplier))];
                sel.innerHTML = '<option value="">-- בחר ספק --</option>' + supps.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
                if (prev && supps.includes(prev)) sel.value = prev;
            }
            renderDeliveryMatch();
        }

        // Older returns stored just a negative amount, without an explicit flag.
        function isDeliveryReturn(note) {
            return note.docType === 'delivery_note' && (note.deliveryReturn === true || Number(note.amount) < 0);
        }

        function aggregateItemsByKey(docs) {
            const map = Object.create(null);
            docs.forEach(d => {
                if (!Array.isArray(d.items)) return;
                const direction = isDeliveryReturn(d) ? -1 : 1;
                d.items.forEach(it => {
                    const key = normalizeItemKey(it?.name);
                    if (!key) return;
                    const q = it.quantity == null || String(it.quantity).trim() === '' ? NaN : Number(it.quantity);
                    const qty = Number.isFinite(q) ? Math.abs(q) : (direction < 0 ? 0 : 1);
                    const price = Math.abs(Number(it.price)) || 0;
                    if (!map[key]) map[key] = { name: String(it.name), qty: 0, total: 0 };
                    map[key].qty += direction * qty;
                    map[key].total += direction * price;
                });
            });
            return map;
        }

        // בודק שסכום התעודות של ספק (ופריטיהן) תואם לחשבונית המרכזת של אותו חודש
        window.renderDeliveryMatch = function() {
            const supSel = document.getElementById('deliveryMatchSupplier');
            const invWrap = document.getElementById('consolidatedInvoiceWrap');
            const invSel = document.getElementById('consolidatedInvoiceSelect');
            const out = document.getElementById('deliveryMatchResult');
            if (!supSel || !out) return;

            const supplier = supSel.value;
            if (!supplier) { out.innerHTML = ''; invWrap.classList.add('hidden'); return; }

            const notes = monthlyNotes.filter(n => n.supplier === supplier);
            const notesTotal = round2(notes.reduce((t, n) => t + (Number(n.amount) || 0), 0));
            const noAmountCount = notes.filter(n => !(Math.abs(Number(n.amount)) > 0)).length;
            const returnsWithIncompleteItems = notes.some(n => isDeliveryReturn(n) && (!Array.isArray(n.items) || !n.items.length || n.items.some(it =>
                !normalizeItemKey(it?.name) || it.quantity == null || String(it.quantity).trim() === '' || !Number.isFinite(Number(it.quantity)))));
            const invoices = monthlyInvoices.filter(i => i.supplier === supplier && (Number(i.amount) || 0) > 0);

            const box = (bg, border, color, html) => `<div style="background:${bg}; border:1px solid ${border}; color:${color}; border-radius:8px; padding:8px; margin-top:8px; font-size:0.85em; text-align:right;">${html}</div>`;

            if (invoices.length === 0) {
                invWrap.classList.add('hidden');
                out.innerHTML = box('#fff3cd', '#ffeeba', '#856404',
                    `עדיין לא נקלטה חשבונית לספק זה בחודש הנוכחי.<br>סה"כ ${notes.length} תעודות עד כה: <b>${notesTotal.toFixed(2)} ₪</b>`);
                return;
            }

            const prevChoice = invSel.value;
            invSel.innerHTML = `<option value="__all__">כל חשבוניות הספק החודש (${invoices.length})</option>`
                + invoices.map(inv => `<option value="${esc(inv.id)}">${esc(inv.invoiceNumber || 'ללא מספר')} - ${(Number(inv.amount) || 0).toFixed(2)} ₪</option>`).join('');
            const valid = prevChoice === '__all__' || invoices.some(i => i.id === prevChoice);
            invSel.value = valid ? prevChoice : (invoices.length === 1 ? invoices[0].id : '__all__');
            invWrap.classList.remove('hidden');

            const chosen = invSel.value === '__all__' ? invoices : invoices.filter(i => i.id === invSel.value);
            const invoiceTotal = round2(chosen.reduce((t, i) => t + (Number(i.amount) || 0), 0));
            const diff = round2(invoiceTotal - notesTotal);
            const tolerance = Math.max(2, invoiceTotal * 0.005);
            const diffWithVat = round2(invoiceTotal - notesTotal * (1 + CURRENT_VAT_RATE));

            let statusHtml;
            if (Math.abs(diff) <= tolerance) {
                statusHtml = box('#eaf7ee', '#c3e6cb', '#1e7e34', '✅ <b>הסכומים תואמים.</b>');
            } else if (Math.abs(diffWithVat) <= tolerance) {
                statusHtml = box('#eaf7ee', '#c3e6cb', '#1e7e34', `✅ <b>תואם</b> - סכומי התעודות ללא מע"מ (${round2(notesTotal * (1 + CURRENT_VAT_RATE)).toFixed(2)} ₪ אחרי מע"מ).`);
            } else if (diff > 0) {
                statusHtml = box('#f8d7da', '#f5c6cb', '#721c24', `❌ <b>אין התאמה:</b> בחשבונית <b>${diff.toFixed(2)} ₪ יותר</b> מסכום התעודות. ייתכן שתעודה לא נסרקה, או שהספק חייב בסכום גבוה מהמצופה.`);
            } else {
                statusHtml = box('#f8d7da', '#f5c6cb', '#721c24', `❌ <b>אין התאמה:</b> בחשבונית <b>${Math.abs(diff).toFixed(2)} ₪ פחות</b> מסכום התעודות. ייתכן שתעודה לא נכללה בחשבונית, או שחסר זיכוי.`);
            }

            const warnings = [];
            if (noAmountCount > 0) warnings.push(`${noAmountCount} תעודות ללא סכום לא נספרו בסיכום - בדוק אותן ידנית.`);
            if (returnsWithIncompleteItems) warnings.push('לא בכל ההחזרות נקלטו שמות וכמויות של הפריטים. יש לבדוק מול התעודות.');
            const numCount = {};
            notes.forEach(n => { const k = String(n.invoiceNumber || '').trim(); if (k) numCount[k] = (numCount[k] || 0) + 1; });
            const dupNums = Object.keys(numCount).filter(k => numCount[k] > 1);
            if (dupNums.length > 0) warnings.push(`מספרי תעודה שנקלטו יותר מפעם אחת: ${dupNums.map(esc).join(', ')} (ייתכן שנסרקו פעמיים).`);
            const warnHtml = warnings.length ? box('#fff3cd', '#ffeeba', '#856404', warnings.map(w => '⚠️ ' + w).join('<br>')) : '';

            // השוואה ברמת פריט (רק אם גם בחשבונית וגם בתעודות זוהו פריטים)
            const nMap = aggregateItemsByKey(notes);
            const iMap = aggregateItemsByKey(chosen);
            let itemsHtml = '';
            if (Object.keys(iMap).length === 0) {
                itemsHtml = '<div style="font-size:0.8em; color:#666; margin-top:8px;">בחשבונית לא זוהו פריטים מפורטים - נבדק הסכום בלבד.</div>';
            } else if (Object.keys(nMap).length === 0) {
                itemsHtml = '<div style="font-size:0.8em; color:#666; margin-top:8px;">בתעודות לא זוהו פריטים - נבדק הסכום בלבד.</div>';
            } else {
                const diffs = [];
                const fq = q => String(Math.round(q * 1000) / 1000);
                new Set([...Object.keys(nMap), ...Object.keys(iMap)]).forEach(k => {
                    const n = nMap[k], i = iMap[k];
                    if (n && !i) {
                        if (Math.abs(n.qty) > 0.001 || Math.abs(n.total) >= 0.005) diffs.push(`<b>${esc(n.name)}</b> - קיים בתעודות בלבד (כמות ${fq(n.qty)}, סכום ${n.total.toFixed(2)} ₪)`);
                        return;
                    }
                    if (i && !n) { diffs.push(`<b>${esc(i.name)}</b> - קיים בחשבונית בלבד (כמות ${fq(i.qty)})`); return; }
                    if (Math.abs(n.qty - i.qty) > 0.001) diffs.push(`<b>${esc(n.name)}</b> - כמות: ${fq(n.qty)} בתעודות, ${fq(i.qty)} בחשבונית`);
                    const nu = n.qty ? n.total / n.qty : 0, iu = i.qty ? i.total / i.qty : 0;
                    if (nu > 0 && iu > 0 && Math.abs(iu - nu) / nu > 0.01) {
                        const pct = Math.round((iu - nu) / nu * 1000) / 10;
                        diffs.push(`<b>${esc(n.name)}</b> - מחיר ליחידה: ${nu.toFixed(2)} בתעודות, ${iu.toFixed(2)} בחשבונית (${pct > 0 ? '+' : ''}${pct}%)`);
                    }
                });
                if (diffs.length === 0) {
                    if (!returnsWithIncompleteItems) itemsHtml = box('#eaf7ee', '#c3e6cb', '#1e7e34', '✅ גם הפריטים, הכמויות והמחירים תואמים.');
                } else {
                    itemsHtml = box('#fff3cd', '#ffeeba', '#856404',
                        `<b>הבדלים ברמת פריט (${diffs.length}):</b><br>` + diffs.slice(0, 40).map(d => '• ' + d).join('<br>')
                        + (diffs.length > 40 ? `<br>ועוד ${diffs.length - 40}...` : '')
                        + '<br><span style="font-size:0.9em; opacity:0.8;">שים לב: הבדלי ניסוח בשמות פריטים עלולים ליצור הפרשים מדומים.</span>');
                }
            }

            out.innerHTML = `
                <div style="background:#fff; border:1px solid #ddd; border-radius:8px; padding:8px; margin-top:8px; font-size:0.9em;">
                    <div>סה"כ תעודות (${notes.length}): <b>${notesTotal.toFixed(2)} ₪</b></div>
                    <div>החשבונית המרכזת: <b>${invoiceTotal.toFixed(2)} ₪</b></div>
                    <div>הפרש: <b style="color:${(Math.abs(diff) <= tolerance || Math.abs(diffWithVat) <= tolerance) ? '#27ae60' : '#d9534f'};">${diff.toFixed(2)} ₪</b></div>
                </div>
                ${statusHtml}${warnHtml}${itemsHtml}`;
        };

        // מקטין/מכווץ תמונה בצד הלקוח לפני שליחה, כדי לצמצם משמעותית את זמן ההעלאה
        // (תמונות שצולמו בטלפון מגיעות לרוב בכמה MB - בלי כיווץ ההעלאה איטית מאוד).
        // הרוחב/גובה המקסימליים (1600px) והאיכות (0.85) עדיין נותנים ל-AI טקסט קריא לזיהוי.
        // רזולוציה/איכות מוקטנות למינימום שעדיין נותן ל-AI טקסט קריא בחשבונית ממוצעת.
        // 1280px זו בערך תקרת הרזולוציה הפנימית שרוב מודלי הראייה משתמשים בה בכל מקרה,
        // ואיכות 0.75 עדיין שומרת על קריאות ספרות/טקסט תוך צמצום משמעותי בגודל הקובץ.
        const MAX_UPLOAD_DIMENSION = 2000;   // הועלה מ-1280: ספרות קטנות (6/4) וכתב יד אבדו בכיווץ
        const UPLOAD_JPEG_QUALITY = 0.88;


        // ===== שיפור "כמו סורק": יישור תאורה, ניגודיות וחידוד. נשאר בצבע (כתב יד/חותמות). =====
        // אם התוצאה נראית חריגה - מחזירים את המקור, כדי שלא יהיה יותר גרוע מקודם.
        function enhanceDocument(src) {
            try {
                const W = src.width, H = src.height;
                if (W < 300 || H < 300) return src;
                const sctx = src.getContext('2d', { willReadFrequently: true });
                const img = sctx.getImageData(0, 0, W, H), d = img.data;
                // 1) הערכת רקע (נייר): תמונה קטנה, "סגירה" (max ואז טשטוש) מסירה את הטקסט
                const S = 24;                                  // גודל תא ברקע, בפיקסלים של המקור
                const bw = Math.max(4, Math.round(W / S)), bh = Math.max(4, Math.round(H / S));
                const sm = document.createElement('canvas'); sm.width = bw; sm.height = bh;
                const smc = sm.getContext('2d', { willReadFrequently: true });
                smc.imageSmoothingEnabled = true; smc.imageSmoothingQuality = 'high';
                smc.drawImage(src, 0, 0, bw, bh);
                const sd = smc.getImageData(0, 0, bw, bh).data;
                const lum = new Float32Array(bw * bh);
                for (let i = 0; i < bw * bh; i++) lum[i] = 0.299 * sd[i * 4] + 0.587 * sd[i * 4 + 1] + 0.114 * sd[i * 4 + 2];
                const maxf = (a, r) => { const o = new Float32Array(bw * bh); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let m = 0; for (let yy = Math.max(0, y - r); yy <= Math.min(bh - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(bw - 1, x + r); xx++) { const v = a[yy * bw + xx]; if (v > m) m = v; } o[y * bw + x] = m; } return o; };
                const boxf = (a, r) => { const o = new Float32Array(bw * bh); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let t = 0, c = 0; for (let yy = Math.max(0, y - r); yy <= Math.min(bh - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(bw - 1, x + r); xx++) { t += a[yy * bw + xx]; c++; } o[y * bw + x] = t / c; } return o; };
                const bgS = boxf(maxf(lum, 2), 2);
                // 2) מגדילים את מפת הרקע חזרה (אינטרפולציה חלקה) ומחשבים רווח לכל פיקסל
                const bgc = document.createElement('canvas'); bgc.width = bw; bgc.height = bh;
                const bgctx = bgc.getContext('2d'); const bgd = bgctx.createImageData(bw, bh);
                for (let i = 0; i < bw * bh; i++) { const v = Math.max(0, Math.min(255, bgS[i])); bgd.data[i * 4] = v; bgd.data[i * 4 + 1] = v; bgd.data[i * 4 + 2] = v; bgd.data[i * 4 + 3] = 255; }
                bgctx.putImageData(bgd, 0, 0);
                const big = document.createElement('canvas'); big.width = W; big.height = H;
                const bigc = big.getContext('2d', { willReadFrequently: true });
                bigc.imageSmoothingEnabled = true; bigc.imageSmoothingQuality = 'high';
                bigc.drawImage(bgc, 0, 0, W, H);
                const bg = bigc.getImageData(0, 0, W, H).data;
                // רמת הנייר הכללית (חציון הרקע) - אם הרקע כהה מדי/אחיד מדי, כמעט לא נוגעים
                const sortedBg = Array.from(bgS).sort((a, b) => a - b);
                const paper = sortedBg[Math.floor(sortedBg.length * 0.5)];
                if (paper < 70) return src;                     // תמונה כהה מאוד: לא ננסה "לתקן"
                const target = 248;
                const hist = new Uint32Array(256);
                const out = sctx.createImageData(W, H), od = out.data;
                for (let i = 0, n = W * H; i < n; i++) {
                    const p = i * 4;
                    const g = Math.min(2.2, target / Math.max(60, bg[p]));   // רווח מקסימלי מוגבל, למניעת הגברת רעש
                    const r = d[p] * g, gg = d[p + 1] * g, b = d[p + 2] * g;
                    od[p] = r > 255 ? 255 : r; od[p + 1] = gg > 255 ? 255 : gg; od[p + 2] = b > 255 ? 255 : b; od[p + 3] = 255;
                    hist[(0.299 * od[p] + 0.587 * od[p + 1] + 0.114 * od[p + 2]) | 0]++;
                }
                // 3) מתיחת שחורים: האחוזון ה-1 הופך לשחור, כדי שהדיו ייראה חד יותר (בלי לשנות את הלבן)
                const total = W * H; let acc = 0, black = 0;
                for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.01) { black = v; break; } }
                black = Math.min(black, 90);
                const scale = 255 / Math.max(1, 255 - black);
                // 4) חידוד עדין (unsharp 3x3) על הערוצים
                const tmp = new Uint8ClampedArray(od.length);
                for (let i = 0; i < od.length; i += 4) { tmp[i] = Math.max(0, Math.min(255, (od[i] - black) * scale)); tmp[i + 1] = Math.max(0, Math.min(255, (od[i + 1] - black) * scale)); tmp[i + 2] = Math.max(0, Math.min(255, (od[i + 2] - black) * scale)); tmp[i + 3] = 255; }
                const AMT = 0.6;
                for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
                    const p = (y * W + x) * 4;
                    for (let k = 0; k < 3; k++) {
                        const c = tmp[p + k];
                        const nb = (tmp[p - 4 + k] + tmp[p + 4 + k] + tmp[p - W * 4 + k] + tmp[p + W * 4 + k]) / 4;
                        const v = c + AMT * (c - nb);
                        od[p + k] = v < 0 ? 0 : v > 255 ? 255 : v;
                    }
                    od[p + 3] = 255;
                }
                const oc = document.createElement('canvas'); oc.width = W; oc.height = H;
                oc.getContext('2d').putImageData(out, 0, 0);
                return oc;
            } catch (e) { console.warn('enhanceDocument failed', e); return src; }
        }

        // גודל פלט: גם למסמכים ארוכים שומרים רוחב קריא (עד 3600px לצלע הארוכה), במקום לכווץ ל-2000
        function capDocumentSize(w, h) {
            const long = Math.max(w, h), short = Math.min(w, h);
            let cap = MAX_UPLOAD_DIMENSION;
            if (long / short > 1.6) cap = Math.min(3600, Math.max(MAX_UPLOAD_DIMENSION, Math.round(1500 * (long / short))));
            const sc = Math.min(1, cap / long);
            return [Math.round(w * sc), Math.round(h * sc)];
        }

        function fileToBase64(file) {
            return new Promise((resolve, reject) => {
                const img = new Image();
                const objectUrl = URL.createObjectURL(file);

                img.onload = () => {
                    URL.revokeObjectURL(objectUrl);
                    try {
                        // מקור בגודל מלא (עד 4000px) -> חיתוך לדף ויישור -> שיפור -> התאמת גודל לשליחה
                        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                        const pre = Math.min(1, 4000 / Math.max(w, h));
                        w = Math.round(w * pre); h = Math.round(h * pre);
                        const base = document.createElement('canvas'); base.width = w; base.height = h;
                        base.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, w, h);
                        let work = autoCropDocument(base);          // מחזיר את המקור אם לא זוהה דף
                        work = enhanceDocument(work);
                        const [ow, oh] = capDocumentSize(work.width, work.height);
                        const fin = document.createElement('canvas'); fin.width = ow; fin.height = oh;
                        const fctx = fin.getContext('2d'); fctx.imageSmoothingQuality = 'high';
                        fctx.drawImage(work, 0, 0, ow, oh);
                        resolve(fin.toDataURL('image/jpeg', UPLOAD_JPEG_QUALITY).split(',')[1]);
                    } catch (e) {
                        console.warn('scan processing failed, sending original', e);
                        const c2 = document.createElement('canvas'); c2.width = img.width; c2.height = img.height;
                        c2.getContext('2d').drawImage(img, 0, 0);
                        resolve(c2.toDataURL('image/jpeg', UPLOAD_JPEG_QUALITY).split(',')[1]);
                    }
                };

                img.onerror = () => {
                    URL.revokeObjectURL(objectUrl);
                    // גיבוי: אם הדפדפן לא הצליח לפענח את הקובץ כתמונה, שלח כמו שהוא בלי כיווץ
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result.split(',')[1]);
                    reader.onerror = reject;
                    reader.readAsDataURL(file);
                };

                img.src = objectUrl;
            });
        }

        // ממיר את כל עמודי ה-PDF (עד maxPages) לתמונות JPEG נפרדות, כדי שכל עמוד יזוהה בקריאה משלו
        async function pdfFileToPagesBase64(file, maxPages) {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            const count = Math.min(pdf.numPages, maxPages);
            const pages = [];
            for (let i = 1; i <= count; i++) {
                const page = await pdf.getPage(i);
                const viewport = page.getViewport({ scale: 2 });
                const canvas = document.createElement('canvas');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                const ctx = canvas.getContext('2d');
                await page.render({ canvasContext: ctx, viewport }).promise;
                pages.push(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]);
            }
            return { pages, truncated: pdf.numPages > count };
        }

        // מקבל קובץ אחד או יותר (תמונות ו/או PDF) - כל תמונה/עמוד נחשב עמוד של אותו מסמך
        async function handleScanFiles(event,mode,flow){return runRecognitionFlow(false,flow,owned=>handleScanFilesOwned(event,mode,owned));}
        async function handleScanFilesOwned(event, mode, flow) {
            const files = Array.from(event.target.files || []);
            if (files.length === 0) return;
            scanMode = mode;
            try {
                const pages = [];
                let truncated = false;
                for (const file of files) {
                    const room = MAX_SCAN_PAGES - pages.length;
                    if (room <= 0) { truncated = true; break; }
                    const isPdf = (file.type === 'application/pdf') || /\.pdf$/i.test(file.name || '');
                    if (isPdf) {
                        const r = await pdfFileToPagesBase64(file, room);
                        pages.push(...r.pages);
                        if (r.truncated) truncated = true;
                    } else {
                        pages.push(await fileToBase64(file));
                    }
                }
                if (truncated) alert(`המסמך ארוך מ-${MAX_SCAN_PAGES} עמודים - נסרקו ${MAX_SCAN_PAGES} העמודים הראשונים בלבד.`);
                if(recognitionCurrent(flow))await processScanPages(pages,flow);
            } finally {
                event.target.value = '';
            }
        }

        // ---- בורר עמודים: ברירת מחדל כל העמודים מסומנים; עמוד שהסימון ממנו הוסר לא נשמר ולא מועלה ----
        function makeThumb(b64) {
            return new Promise((resolve) => {
                const im = new Image();
                im.onload = () => {
                    const s = Math.min(1, 220 / Math.max(im.width, im.height));
                    const c = document.createElement('canvas');
                    c.width = Math.max(1, Math.round(im.width * s));
                    c.height = Math.max(1, Math.round(im.height * s));
                    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
                    resolve(c.toDataURL('image/jpeg', 0.6));
                };
                im.onerror = () => resolve('data:image/jpeg;base64,' + b64);
                im.src = 'data:image/jpeg;base64,' + b64;
            });
        }

        function selectedPagesList() {
            return currentScanPages.filter((_, i) => selectedScanPages[i] !== false);
        }

        async function initPageSelection(pages) {
            selectedScanPages = pages.map(() => true);
            lockedScanPages = pages.map(() => false);
            currentScanThumbs = await Promise.all(pages.map(makeThumb));
        }

        // תצוגת המסמך שנסרק בטופס (לפי העמודים המסומנים)
        function renderScanPreviewWrap() {
            const wrap = document.getElementById('invoicePreviewImgWrap');
            if (!wrap) return;
            if (!recognizedImageBase64) {
                wrap.innerHTML = currentScanPages.length
                    ? '<div style="font-size:0.85em; color:#b9770e;">לא נבחר אף עמוד - המסמך יישמר בלי תמונה.</div>'
                    : '';
                return;
            }
            wrap.innerHTML = (recognizedPageCount > 1
                ? `<div style="max-height:280px; overflow-y:auto; border:1px solid #ddd; border-radius:8px;"><a href="#" onclick="openScannedPreview(); return false;"><img src="${recognizedImageBase64}" style="width:100%; display:block;"></a></div><div style="font-size:0.75em; color:#555; margin-top:2px;">${recognizedPageCount} עמודים - לחץ להגדלה</div>`
                : `<a href="#" onclick="openScannedPreview(); return false;"><img src="${recognizedImageBase64}" style="max-width:100%; max-height:220px; border-radius:8px; border:1px solid #ddd; cursor:zoom-in;"></a><div style="font-size:0.75em; color:#555; margin-top:2px;">לחץ להגדלה</div>`)
                + `<div style="margin-top:4px;"><button type="button" class="view-img-btn" onclick="openManualCrop()">✂️ חתוך ידנית (סימון פינות)</button></div>`;
        }

        // בונה מחדש את התמונה שתישמר/תועלה מהעמודים המסומנים בלבד
        async function rebuildScanPreview() {
            const token = ++previewBuildToken;
            const pages = selectedPagesList();
            const built = pages.length ? await buildScanPreview(pages) : null;
            if (token !== previewBuildToken) return;   // נבנתה בינתיים תצוגה חדשה יותר
            recognizedImageBase64 = built;
            recognizedPageCount = pages.length;
            renderScanPreviewWrap();
        }

        function renderPageSelector() {
            const box = document.getElementById('pageSelectorBox');
            if (!box) return;
            if (editingInvoiceId || currentScanPages.length < 2) { box.classList.add('hidden'); box.innerHTML = ''; return; }
            const selCount = selectedPagesList().length;
            const cells = currentScanThumbs.map((t, i) => {
                const on = selectedScanPages[i] !== false;
                const locked = lockedScanPages[i] === true;
                return `<label style="flex:0 0 auto; width:78px; text-align:center; font-weight:normal; margin:0; cursor:${locked ? 'not-allowed' : 'pointer'}; border:2px solid ${on ? '#1877f2' : '#ccd0d5'}; border-radius:8px; padding:3px; background:#fff; opacity:${on ? 1 : 0.45};">
                    <img src="${t}" style="width:100%; height:96px; object-fit:contain; background:#eee; display:block; border-radius:4px;">
                    <span style="display:flex; align-items:center; justify-content:center; gap:4px; font-size:0.8em; margin-top:3px;"><input type="checkbox" style="width:auto; margin:0;" ${on ? 'checked' : ''} ${locked ? 'disabled' : ''} onchange="togglePageSelection(${i}, this.checked)"> עמוד ${i + 1}${locked ? ' (כבר נשמר)' : ''}</span>
                </label>`;
            }).join('');
            box.innerHTML = `<div style="font-size:0.8em; font-weight:600; margin-bottom:4px;">עמודים לשמירה (${selCount} מתוך ${currentScanPages.length}):</div>
                <div style="display:flex; gap:6px; overflow-x:auto; padding-bottom:4px;">${cells}</div>
                <div style="font-size:0.72em; color:#777; margin-top:2px;">עמוד שהסימון ממנו הוסר לא יישמר ולא יועלה.</div>`;
            box.classList.remove('hidden');
        }

        window.togglePageSelection = function(i, checked) {
            if (lockedScanPages[i]) return;   // עמוד שכבר נשמר ברשומה קיימת נעול - אין העברת בעלות או שכפול תוכן
            selectedScanPages[i] = Boolean(checked);
            renderPageSelector();
            scanPreviewPromise = rebuildScanPreview();
        };

        // ---- הוספת עמודים למסמך שכבר נסרק (אחרי שהטופס נפתח) ----
        window.startAddPageCamera = function() {
            if (currentScanPages.length >= MAX_SCAN_PAGES) { alert(`הגעת למקסימום של ${MAX_SCAN_PAGES} עמודים במסמך.`); return; }
            openCameraModal(scanMode, false, true);
        };

        async function addPagesToCurrentScan(newPages,flow){return runRecognitionFlow(true,flow,owned=>addPagesToCurrentScanOwned(newPages,owned));}
        async function addPagesToCurrentScanOwned(newPages,flow) {
            if (!newPages || !newPages.length || currentScanPages.length === 0) return;
            const room = MAX_SCAN_PAGES - currentScanPages.length;
            if (room <= 0) { alert(`הגעת למקסימום של ${MAX_SCAN_PAGES} עמודים במסמך.`); return; }
            if (newPages.length > room) { newPages = newPages.slice(0, room); alert(`נוספו רק ${room} עמודים (מקסימום ${MAX_SCAN_PAGES} במסמך).`); }

            const recognizingEl = document.getElementById('invoiceRecognizing');
            if (!recognizingEl.dataset.baseText) recognizingEl.dataset.baseText = recognizingEl.innerText;
            recognizingEl.classList.remove('hidden');
            setRecognitionControlsDisabled(true);
            try {
                recognizingEl.innerText = `⏳ מעבד ${newPages.length} עמודים נוספים בבקשה מאוחדת...`;
                const newResults = await recognizePages(newPages,flow);
                if(!recognitionCurrent(flow))return;
                const allPages = currentScanPages.concat(newPages);
                const allResults = currentScanResults.concat(newResults);
                const merged = mergePageResults(allResults);
                if (merged.isCredit && merged.amount > 0) merged.amount = -Math.abs(merged.amount);

                currentScanPages = allPages;
                currentScanResults = allResults;
                // Do not teach from a stale pre-append snapshot or a manually regrouped layout.
                correctionRawSnapshot=null;
                currentScanMeta=scanVerificationMeta(merged,currentScanMeta||{});
                updateScanVerificationNotice();
                // עמודים חדשים מסומנים כברירת מחדל; סימונים קיימים נשמרים
                selectedScanPages = selectedScanPages.concat(newPages.map(() => true));
                lockedScanPages = lockedScanPages.concat(newPages.map(() => false));
                currentScanThumbs = currentScanThumbs.concat(await Promise.all(newPages.map(makeThumb)));
                scanPreviewPromise = rebuildScanPreview();
                await scanPreviewPromise;
                renderPageSelector();

                // פריטים: מאוחדים מכל העמודים
                recognizedItemsList = Array.isArray(merged.items) ? merged.items : [];
                document.getElementById('invoiceItemsDisplay').innerHTML = (recognizedItemsList.length
                    ? itemsEditHtml()
                    : 'לא זוהו פרטים בשרת.') + chargesHtml(merged.charges);

                // סכום: מתעדכן רק אם המשתמש לא שינה אותו ידנית
                const amountInput = document.getElementById('invoiceAmountInput');
                if (typeof merged.amount === 'number' && (amountInput.value === '' || readEffectiveInvoiceAmount() === lastAutoAmount)) {
                    setCreditMode(merged.amount < 0);
                    amountInput.value = merged.amount < 0 ? String(Math.abs(merged.amount)) : String(merged.amount);
                    lastAutoAmount = merged.amount;
                }
                // שדות כותרת: ממלאים רק ריקים
                const numberInput = document.getElementById('invoiceNumberInput');
                if (!numberInput.value.trim() && merged.invoiceNumber) numberInput.value = merged.invoiceNumber;
                const dateInput = document.getElementById('invoiceDateInput');
                if (!dateInput.value && isValidIsoDate(merged.invoiceDate)) dateInput.value = merged.invoiceDate;
                const payInput = document.getElementById('invoicePaymentMethodInput');
                if (!payInput.value.trim() && merged.paymentMethod) payInput.value = merged.paymentMethod;
                const supSel = document.getElementById('invoiceSupplierSelect');
                if (scanMode !== 'income' && !supSel.value && merged.supplier) {
                    const m = matchSupplier(String(merged.supplier), String(merged.taxId || ''));
                    if (m) supSel.value = m;
                }

                // כתב יד מהעמודים החדשים נוסף לרשימה
                const addedNotes = normalizeHandwrittenNotes(newResults.reduce((acc, r) => acc.concat(Array.isArray(r.handwrittenNotes) ? r.handwrittenNotes : []), []));
                handwrittenNotesList = handwrittenNotesList.concat(addedNotes);
                renderHandwrittenBox();
                const hwStatus = document.getElementById('handwritingStatus');
                if (hwStatus && handwrittenNotesList.length) hwStatus.innerHTML = '';

                const mismatchBox = document.getElementById('mismatchWarningBox');
                if (mismatchBox) {
                    const showMismatch = itemsMismatchTotal(merged);
                    mismatchBox.classList.toggle('hidden', !showMismatch);
                    const det = showMismatch ? itemsMismatchDetail(merged) : '';
                    mismatchBox.innerHTML = '⚠️ בדוק את הסכום מול החשבונית.' + (det ? '<details style="font-weight:normal;font-size:0.9em;margin-top:4px"><summary>פרטים נוספים</summary>' + esc(det) + '</details>' : '');
                }
                refreshDateHint(); refreshNumberHint();
                refreshPriceAlerts(true);
            } catch (err) {
                recognitionError(flow,"פירוט השגיאה: " + err.message);
            } finally {
                recognizingEl.innerText = recognizingEl.dataset.baseText;
                recognizingEl.classList.add('hidden');
                setRecognitionControlsDisabled(false);
            }
        }

        async function handleAddPageFiles(event){return runRecognitionFlow(true,null,flow=>handleAddPageFilesOwned(event,flow));}
        async function handleAddPageFilesOwned(event,flow) {
            const files = Array.from(event.target.files || []);
            try {
                if (!files.length) return;
                const room = MAX_SCAN_PAGES - currentScanPages.length;
                const pages = [];
                for (const file of files) {
                    const left = room - pages.length;
                    if (left <= 0) break;
                    const isPdf = (file.type === 'application/pdf') || /\.pdf$/i.test(file.name || '');
                    if (isPdf) pages.push(...(await pdfFileToPagesBase64(file, left)).pages);
                    else pages.push(await fileToBase64(file));
                }
                if(recognitionCurrent(flow))await addPagesToCurrentScan(pages,flow);
            } finally {
                event.target.value = '';
            }
        }

        // כתובת ה-Cloud Function שמבצעת את הזיהוי בפועל (שומרת את מפתח ה-AI בצד שרת, לא בדפדפן).
        // יש להחליף בכתובת האמיתית לאחר פריסת הפונקציה recognizeInvoice (ראו קובץ הפונקציה הנפרד).
        const RECOGNIZE_FUNCTION_URL = "https://recognizeinvoice-vngzfxix3a-uc.a.run.app";
        const INVOICE_IMAGE_PROXY_URL = "https://invoiceimageproxy-vngzfxix3a-uc.a.run.app";

        function setRecognitionControlsDisabled(disabled) {
            const busy=recognitionBusy();
            document.querySelectorAll('[data-recognition-trigger]').forEach(btn=>btn.disabled=busy || (recognitionReviewOpen()&&!btn.closest('#addPagesRow')));
            document.querySelectorAll('[data-recognition-new]').forEach(btn=>btn.disabled=busy||recognitionReviewOpen());
            const fileInput = document.getElementById('fileUploadInput');
            if(fileInput)fileInput.disabled=busy||recognitionReviewOpen();
            const addInput=document.getElementById('addPageFileInput');if(addInput)addInput.disabled=busy;
            document.querySelectorAll('#saveInvoiceBtn,#saveAndPrintBtn,#printOnlyBtn,#splitReviewNav button,#splitReviewEnd button').forEach(btn=>{btn.disabled=busy||splitNavigationBusy;});
        }

        // בודק אם סכום הפריטים שזוהו רחוק מהסכום הכולל - סימן שה-AI כנראה פספס או המציא פרטים
        // שיעור המע"מ הנוכחי בישראל (2026). בהרבה חשבוניות שורות הפריטים מוצגות לפני מע"מ,
        // בעוד הסכום הכולל המדווח כולל מע"מ - זה תקין ולא "פער" אמיתי, וצריך לזהות את הדפוס הזה.
        const CURRENT_VAT_RATE = 0.18;

        // הצגת חיובים/זיכויים ברמת מסמך (הובלה/אגרות/הנחות/עיגול) - מופרדים מהפריטים כדי לא לזהם את המחירון
        function chargesHtml(charges) {
            if (!Array.isArray(charges) || !charges.length) return '';
            return '<div style="margin-top:6px; font-size:0.92em; color:#555;">חיובים/זיכויים נוספים ברמת המסמך (לא נכנסים למחירון):<br>' +
                charges.map(c => `• ${esc(c.label || 'חיוב')} (${esc(String(c.amount))} ₪)`).join('<br>') + '</div>';
        }

        // נתיב דטרמיניסטי: כשהשרת החזיר ערכי סיכום מודפסים (חוזה חדש) - משווים מולם בלבד.
        // ערכים חסרים אינם "פטור ממע\"מ" ואינם רשות לעבור בשקט: סכום-ביניים מודפס בלי שורת מע"מ = אזהרה.
        // אפסילון 0.05 סופג עיגול הדפסה של הספק בלבד (כמו סטיית 0.03 פנימית במסמך) - לא פערי חילוץ.
        const PRINT_EPSILON = 0.05;
        function itemsMismatchDetail(parsed) {
            if (!parsed || typeof parsed.amount !== 'number') return '';
            if (parsed.subtotalBeforeVat == null && parsed.vatAmount == null && !(Array.isArray(parsed.charges) && parsed.charges.length)) return '';
            const items = Array.isArray(parsed.items) ? parsed.items : [];
            const itemsSum = items.reduce((s, it) => s + Math.abs(Number(it.price) || 0), 0);
            const chargesSum = (parsed.charges || []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
            const amount = Math.abs(parsed.amount);
            if (parsed.subtotalBeforeVat != null) {
                const d1 = (itemsSum + chargesSum) - parsed.subtotalBeforeVat;
                if (Math.abs(d1) > PRINT_EPSILON) return `פער ${round2(d1)} ₪ בין פרטים+חיובים (${round2(itemsSum + chargesSum)}) לסכום-הביניים המודפס (${parsed.subtotalBeforeVat})`;
                if (parsed.vatAmount != null) {
                    const d2 = (parsed.subtotalBeforeVat + parsed.vatAmount) - amount;
                    if (Math.abs(d2) > PRINT_EPSILON) return `פער ${round2(d2)} ₪ בין סכום-ביניים+מע"מ מודפסים לסכום הכולל`;
                    return '';
                }
                return 'מודפס סכום-ביניים ללא שורת מע"מ - ההתאמה לא מאומתת';
            }
            const d0 = (itemsSum + chargesSum) - amount;
            return Math.abs(d0) > PRINT_EPSILON ? `פער ${round2(d0)} ₪ בין פרטים+חיובים לסכום הכולל` : '';
        }

        function itemsMismatchTotal(parsed) {
            // נתיב ערכים מודפסים: פרט כלשהו = אזהרה (הפער בפועל מוצג; לא מתקנים דבר)
            if (itemsMismatchDetail(parsed) !== '') return true;
            const hasPrintedFields = parsed && (parsed.subtotalBeforeVat != null || parsed.vatAmount != null || (Array.isArray(parsed.charges) && parsed.charges.length));
            if (hasPrintedFields) return false;   // נבדק ונמצא תקין מול ערכים מודפסים - לא נופלים להיוריסטיקה
            if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) return false;
            if (typeof parsed.amount !== 'number') return false;

            // אם רוב הפריטים לא כוללים מחיר בכלל (זיהוי חלקי בלבד, נפוץ בחשבוניות שירותים/אגרות
            // שאינן מפורטות כרשימת מוצרים) - אין בסיס אמין להשוואה, ולא נכון להתריע.
            const itemsWithPrice = parsed.items.filter(it => Number(it.price) > 0).length;
            if (itemsWithPrice < Math.ceil(parsed.items.length / 2)) return false;

            const itemsSum = Math.abs(parsed.items.reduce((sum, it) => sum + (Number(it.price) || 0), 0));
            if (itemsSum === 0) return false; // מחירי הפריטים לא זוהו כלל - אין למה להשוות

            const amount = Math.abs(parsed.amount);
            // סף גמיש: הפער המותר הוא הגדול מבין 3% מהסכום הכולל או 2 ₪ (עיגולים/הנחות קטנות לא ייחשבו לפער)
            const tolerance = Math.max(2, amount * 0.03);

            const matchesAsIs = Math.abs(itemsSum - amount) <= tolerance;
            // דפוס נפוץ: מחירי הפריטים לפני מע"מ, הסכום הכולל אחרי מע"מ - זה תקין ולא פער אמיתי
            const matchesWithVatAdded = Math.abs((itemsSum * (1 + CURRENT_VAT_RATE)) - amount) <= tolerance;

            return !(matchesAsIs || matchesWithVatAdded);
        }

        // הנחיות נוספות לשרת (נשלחות בשדה extraInstructions - ראה גם server-prompt-addendum.txt)
        const EXTRA_OCR_INSTRUCTIONS =
            "Digits 4 and 6 are easily confused in dates and document numbers: look at the closed loop of 6 vs the open/angled top of 4, and read each digit separately. " +
            "Dates in Israeli documents are DD/MM/YYYY (or DD.MM.YY). Return invoiceDate as YYYY-MM-DD. " +
            "The document title decides docType: 'תעודת משלוח' / 'תעודת אספקה' = delivery_note; 'חשבונית' / 'חשבונית מס' / 'חשבונית זיכוי' = invoice. " +
            "Report ANY handwriting (ink pen / pencil) in handwrittenNotes: 'חסר', 'לא סופק', 'אזל', crossed-out or overwritten quantities (printedQty -> handwrittenQty), and free notes. Return [] if none.";

        let currentScanMeta = null;   // תוצאות אימות בין שתי קריאות (תאריך/מספר/סוג/כתב יד) לסריקה הנוכחית

        // חיתוך החלק העליון של העמוד (כותרת: סוג מסמך, מספר, תאריך) - כך המודל רואה אותו בגדול יותר
        function cropPageHeader(base64, fraction = 0.4) {
            return new Promise((resolve, reject) => {
                const im = new Image();
                im.onload = () => {
                    const h = Math.round(im.height * fraction);
                    const c = document.createElement('canvas');
                    c.width = im.width; c.height = h;
                    c.getContext('2d').drawImage(im, 0, 0, im.width, h, 0, 0, im.width, h);
                    resolve(c.toDataURL('image/jpeg', 0.92).split(',')[1]);
                };
                im.onerror = reject;
                im.src = `data:image/jpeg;base64,${base64}`;
            });
        }

        function isValidIsoDate(s) {
            if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
            const d = new Date(s + 'T00:00:00Z');
            return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
        }
        function fmtIsoDate(s) { return s.split('-').reverse().join('/'); }

        // הערכת סבירות תאריך: עתידי / מחוץ לחודש הנבחר / ישן מדי
        function dateProblem(s) {
            if (!isValidIsoDate(s)) return 'invalid';
            const now = new Date();
            const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
            const tomorrow = new Date(new Date(today + 'T00:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
            if (s > tomorrow) return 'future';
            const yearAgo = new Date(new Date(today + 'T00:00:00Z').getTime() - 365 * 86400000).toISOString().slice(0, 10);
            if (s < yearAgo) return 'old';
            const monthEl = document.getElementById('invoiceMonthSelect');
            if (monthEl && monthEl.value && s.slice(0, 7) !== monthEl.value) return 'outside';
            return '';
        }

        // הצעות תיקון: מחליף 4<->6 בספרות התאריך ומחזיר רק תאריכים סבירים (בחודש הנבחר)
        function digitSwapSuggestions(s) {
            if (!isValidIsoDate(s)) return [];
            const pos = [];
            for (let i = 0; i < s.length; i++) if (s[i] === '4' || s[i] === '6') pos.push(i);
            if (!pos.length || pos.length > 6) return [];
            const out = [];
            for (let mask = 1; mask < (1 << pos.length); mask++) {
                const arr = s.split('');
                let n = 0;
                pos.forEach((p, k) => { if (mask & (1 << k)) { arr[p] = arr[p] === '4' ? '6' : '4'; n++; } });
                const cand = arr.join('');
                if (isValidIsoDate(cand) && dateProblem(cand) === '') out.push({ cand, n });
            }
            return out.sort((a, b) => a.n - b.n).slice(0, 3).map(o => o.cand);
        }

        // משווה קריאת עמוד מלא מול קריאת כותרת מוגדלת. כשיש אי-התאמה - מסמן ומציע את שתי האפשרויות
        // ---- למידת העדפת תאריך לכל ספק: כששתי הקריאות חלוקות, זוכרים איזו מהן נבחרה ----
        let dateReadPrefs = null;   // { שם ספק: { header: n, full: n } }
        async function ensureDatePrefs() {
            if (dateReadPrefs !== null) return;
            try {
                const snap = await getDoc(getSettingsDoc('date_read_prefs'));
                dateReadPrefs = (snap.exists() && snap.data().suppliers) || {};
            } catch (e) { dateReadPrefs = {}; }
        }
        // מחזיר 'full' / 'header' רק אם יש העדפה ברורה (לפחות 3 בחירות ויתרון של 2); אחרת '' = ברירת המחדל (כותרת)
        function preferredDateSource(supplier) {
            const p = supplier && dateReadPrefs && dateReadPrefs[supplier];
            if (!p) return '';
            const h = p.header || 0, f = p.full || 0;
            if (f >= 3 && f - h >= 2) return 'full';
            if (h >= 3 && h - f >= 2) return 'header';
            return '';
        }
        async function learnDateChoice(supplier, finalDate, meta) {
            try {
                if (!meta || !meta.dateConflict || !meta.userChanged || !supplier || !finalDate || navigator.onLine === false) return;
                let src = null;
                if (finalDate === meta.dateFull) src = 'full';
                else if (finalDate === meta.dateHdr) src = 'header';
                if (!src) return;   // תיקון ידני לתאריך שלישי - לא לומדים ממנו
                const ref = getSettingsDoc('date_read_prefs');
                const updated = await runTransaction(db, async tx=>{
                    const snap = await tx.get(ref);
                    const prefs = {...(snap.exists() && snap.data().suppliers || {})};
                    const cur = {...(prefs[supplier] || {header:0,full:0})};
                    cur[src] = (cur[src] || 0) + 1;
                    if ((cur.header||0)+(cur.full||0)>20) {cur.header=Math.round((cur.header||0)/2);cur.full=Math.round((cur.full||0)/2);}
                    prefs[supplier]=cur;
                    tx.set(ref,{suppliers:prefs});
                    return prefs;
                });
                dateReadPrefs = updated;
            } catch (e) {
                console.warn('שמירת העדפת תאריך נכשלה:', e);
                showToast('⚠️ המסמך נשמר, אך בחירת התאריך לא נשמרה ללמידה.', 'err');
            }
        }

        // תאריך לא סביר = עתידי או ישן מעל שנה (חשבוניות לא נקראות כך - כמעט תמיד בלבול 4/6)
        function isImplausibleDate(s) {
            const p = dateProblem(s);
            return p === 'future' || p === 'old';
        }
        // אם התאריך שנקרא לא סביר, ויש בדיוק תיקון אחד של 4<->6 שמביא אותו לחודש הנבחר - מתקנים אוטומטית ומסמנים
        function autoFixImplausibleDate(parsed, meta) {
            const d = parsed && parsed.invoiceDate;
            if (!isValidIsoDate(d) || !isImplausibleDate(d)) return;
            const cands = digitSwapSuggestions(d);
            if (cands.length === 1) {
                meta.dateAutoFrom = d;
                parsed.invoiceDate = cands[0];
            }
        }

        function reconcileHeader(parsed, hdr) {
            const meta = { dateConflict: false, dateAlt: '', numberConflict: false, numberAlt: '', typeConflict: false };
            if (!hdr) { autoFixImplausibleDate(parsed, meta); return meta; }
            // A malformed/incomplete verifier is evidence for review, not authority to replace a read.
            if (hdr.idContract?.valid === false || [parsed.verification, ...(parsed._pageVerifications || [])].some(v => v && (v.status === 'incomplete' || v.coverageComplete === false || v.header?.idContract?.valid === false))) {
                const a = String(parsed.invoiceNumber || '').trim(), b = String(hdr.invoiceNumber || '').trim();
                if (b && a !== b) { meta.numberConflict = true; meta.numberAlt = b; }
                if (isValidIsoDate(hdr.invoiceDate) && parsed.invoiceDate !== hdr.invoiceDate) {
                    meta.dateConflict = true; meta.dateAlt = hdr.invoiceDate;
                }
                return meta;
            }
            const dA = isValidIsoDate(parsed.invoiceDate) ? parsed.invoiceDate : '';
            const dB = isValidIsoDate(hdr.invoiceDate) ? hdr.invoiceDate : '';
            if (dA && dB && dA !== dB) {
                meta.dateConflict = true; meta.dateFull = dA; meta.dateHdr = dB;
                const supKey = matchSupplier(parsed.supplier || hdr.supplier, parsed.taxId || hdr.taxId);
                const badA = isImplausibleDate(dA), badB = isImplausibleDate(dB);
                if (badA !== badB) {
                    // רק אחת הקריאות סבירה (לא עתידית / לא ישנה מעל שנה) - בוחרים אותה אוטומטית
                    if (badB) { meta.dateAlt = dB; parsed.invoiceDate = dA; }
                    else { meta.dateAlt = dA; parsed.invoiceDate = dB; }
                }
                else if (preferredDateSource(supKey) === 'full') { meta.dateAlt = dB; parsed.invoiceDate = dA; meta.datePrefApplied = true; }
                else { meta.dateAlt = dA; parsed.invoiceDate = dB; if (preferredDateSource(supKey) === 'header') meta.datePrefApplied = true; }
            }
            else if (!dA && dB) parsed.invoiceDate = dB;
            autoFixImplausibleDate(parsed, meta);
            const learnedDate=parsed.learning?.changes?.find(c=>c.field==='invoiceDate');
            if(learnedDate && isValidIsoDate(learnedDate.after)) {parsed.invoiceDate=learnedDate.after;meta.dateConflict=true;meta.dateAlt=hdr.invoiceDate||learnedDate.before;}
            const nA = String(parsed.invoiceNumber || '').trim();
            const nB = String(hdr.invoiceNumber || '').trim();
            if (nA && nB && nA !== nB) { meta.numberConflict = true; meta.numberAlt = nB; }
            else if (!nA && nB) parsed.invoiceNumber = nB;
            if (!parsed.taxId && hdr.taxId) parsed.taxId = hdr.taxId;
            if (!parsed.supplier && hdr.supplier) parsed.supplier = hdr.supplier;
            return meta;
        }

        function hintChip(label, onclickCode) {
            return `<button type="button" onclick="${onclickCode}" style="width:auto; margin:2px 4px 2px 0; padding:2px 8px; font-size:0.95em; background:#fff; color:#b9770e; border:1px solid #e67e22; border-radius:12px; cursor:pointer;">${label}</button>`;
        }

        window.applyDateSuggestion = function(iso) {
            const el = document.getElementById('invoiceDateInput');
            if (el && isValidIsoDate(iso)) { el.value = iso; refreshDateHint(); }
        };
        window.applyNumberSuggestion = function(num) {
            const el = document.getElementById('invoiceNumberInput');
            if (el) { el.value = num; refreshNumberHint(); }
        };

        window.refreshDateHint = function() {
            const el = document.getElementById('dateHint');
            const input = document.getElementById('invoiceDateInput');
            if (!el || !input) return;
            if (editingInvoiceId || !input.value) { el.innerHTML = ''; return; }
            const v = input.value;
            const msgs = [];
            const sugg = [];
            const meta = currentScanMeta || {};
            if (meta.dateAutoFrom && meta.dateAutoFrom !== v) {
                msgs.push('התאריך תוקן אוטומטית (נקרא ' + fmtIsoDate(meta.dateAutoFrom) + ', בלבול 4/6) - בדוק מול התמונה.');
                sugg.push(meta.dateAutoFrom);
            }
            if (meta.dateConflict && meta.dateAlt && meta.dateAlt !== v) {
                msgs.push('שתי קריאות של המסמך נתנו תאריכים שונים - בדוק מול התמונה.' + (meta.datePrefApplied ? ' (נבחרה הקריאה שבחרת בדרך כלל אצל ספק זה)' : ''));
                sugg.push(meta.dateAlt);
            }
            const prob = dateProblem(v);
            const probText = { future: 'התאריך עתידי', old: 'התאריך ישן מעל שנה', outside: 'התאריך מחוץ לחודש שנבחר' }[prob];
            if (probText) {
                if(prob==='outside') {
                    const months=['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
                    const chosen=document.getElementById('invoiceMonthSelect')?.value||'';
                    msgs.push('התאריך ב'+months[Number(v.slice(5,7))-1]+' '+v.slice(0,4)+'; החודש שנבחר הוא '+months[Number(chosen.slice(5,7))-1]+' '+chosen.slice(0,4)+'.');
                } else msgs.push(probText+' - בדוק מול המקור.');
                digitSwapSuggestions(v).forEach(c => { if (!sugg.includes(c)) sugg.push(c); });
            }
            if (!msgs.length) { el.innerHTML = ''; return; }
            el.innerHTML = `<div style="color:#b9770e;">⚠️ ${msgs.join(' ')}</div>` +
                (sugg.length ? `<div>אולי: ${sugg.map(c => hintChip(fmtIsoDate(c), `applyDateSuggestion('${c}')`)).join('')}</div>` : '');
        };

        window.refreshNumberHint = function() {
            const el = document.getElementById('numberHint');
            const input = document.getElementById('invoiceNumberInput');
            if (!el || !input) return;
            const meta = currentScanMeta || {};
            if (editingInvoiceId || !meta.numberConflict || !meta.numberAlt || meta.numberAlt === input.value.trim()) { el.innerHTML = ''; return; }
            const safe = esc(meta.numberAlt);
            el.innerHTML = `<div style="color:#b9770e;">⚠️ שתי קריאות נתנו מספר שונה - בדוק מול התמונה.</div><div>אולי: ${hintChip(safe, `applyNumberSuggestion(this.textContent)`)}</div>`;
        };

        // One client request for all pages. No client retry, per-page fallback or header request.
        // This candidate expects two independent provider reads, capped at three server-side. Legacy server metadata remains explicitly unverified.
        async function recognizePages(pages,flow) {
            let idTok = '';
            await fbAuth.authStateReady();
            if (fbAuth.currentUser) idTok = await fbAuth.currentUser.getIdToken();
            const headerImages = await Promise.all(pages.map(p=>cropPageHeader(p)));
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 125000);
            let response, data;
            try {
                response = await fetch(RECOGNIZE_FUNCTION_URL, {
                    method: 'POST', signal: controller.signal,
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idTok },
                    body: JSON.stringify({ images: pages, headerImages, mediaType: 'image/jpeg', suppliers: suppliersList,
                        role:scanMode, detectDocType: true, detectHandwriting: true, extraInstructions: EXTRA_OCR_INSTRUCTIONS })
                });
                data = await response.json();
            } finally { clearTimeout(timer); }
            if(!recognitionCurrent(flow))throw new Error('בקשה ישנה הסתיימה; התוצאה לא הוצגה.');
            if (!response.ok || data.error) throw new Error(data.error || `שגיאת שרת (${response.status})`);
            if (data.contractVersion !== 2 || !Array.isArray(data.results) || data.results.length !== pages.length
                || data.results.some(r => !r || typeof r !== 'object' || Array.isArray(r))) {
                throw new Error('תשובת זיהוי לא תקינה: מספר העמודים או גרסת החוזה אינם תואמים. לא בוצע ניסיון נוסף.');
            }
            if(data.pipelineVersion===1 && data.results.some(r=>!r.verification || !['compared','conflict','incomplete','unavailable'].includes(r.verification.status))) throw new Error('חסר סטטוס בדיקה לכל עמוד.');
            if(data.learning?.status==='applied_for_review') showToast('הופעלו דוגמאות תיקון קודמות. יש לבדוק את התוצאה מול המסמך.');
            const missing = data.results.map((r, i) => r.error || r.unrecognised ? i + 1 : null).filter(Boolean);
            const needsReview = data.partial || data.amountMismatch || data.degraded || missing.length
                || data.results.some(r => r.partial || (r.reconciliation && r.reconciliation.status === 'mismatch'));
            if (needsReview) {
                const warning = '⚠️ תוצאת הזיהוי דורשת בדיקה ידנית.'
                    + (missing.length ? ' עמודים שלא זוהו: ' + missing.join(', ') + '.' : '')
                    + (data.warning ? ' ' + String(data.warning) : '')
                    + ' לא יושלמו נתונים חסרים ולא יבוצע ניסיון זיהוי נוסף.';
                data.results.forEach(r => { r._reviewWarnings = [warning]; });
            }
            return data.results;
        }

        // מאחד תוצאות זיהוי של כמה עמודים לתוצאה אחת:
        // פרטי הכותרת נלקחים מהעמוד הראשון שבו הם זוהו, הפריטים מצטברים מכל העמודים,
        // והסכום הכולל נלקח מהעמוד האחרון שבו זוהה סכום (בדרך כלל שם נמצא הסה"כ).
        function mergePageResults(results) {
            const merged = { items: [] };
            results.forEach(r => {
                if (!r) return;
                ['customer', 'supplier', 'invoiceNumber', 'invoiceDate', 'invoiceDateRaw', 'docTitle', 'paymentMethod', 'docType', 'taxId'].forEach(k => {
                    if (!merged[k] && r[k]) merged[k] = r[k];
                });
                if (Array.isArray(r.items)) merged.items.push(...r.items);
                if (r.isCredit) merged.isCredit = true;
                if (Array.isArray(r.handwrittenNotes)) merged.handwrittenNotes = (merged.handwrittenNotes || []).concat(r.handwrittenNotes);
                if (typeof r.amount === 'number') merged.amount = r.amount;
                // שדות חוזה חדשים: עמלות/מזהים מכל העמודים, ערכי סיכום מודפסים ראשונים-לא-ריקים
                if (Array.isArray(r.charges) && r.charges.length) merged.charges = (merged.charges || []).concat(r.charges);
                if (Array.isArray(r.taxIds) && r.taxIds.length) {
                    merged.taxIds = merged.taxIds || [];
                    r.taxIds.forEach(t => { if (t && t.value && !merged.taxIds.some(x => x.value === t.value)) merged.taxIds.push(t); });
                }
                if (typeof r.subtotalBeforeVat === 'number' && merged.subtotalBeforeVat == null) merged.subtotalBeforeVat = r.subtotalBeforeVat;
                if (typeof r.vatAmount === 'number' && merged.vatAmount == null) merged.vatAmount = r.vatAmount;
                if (r.idAmbiguous) merged.idAmbiguous = true;
            });
            const verifications = results.flatMap(r => r && r._pageVerifications || (r ? [r.verification || {status:'unavailable',header:null,conflicts:[]}] : []));
            merged._reviewWarnings = [...new Set(results.flatMap(r => r?._reviewWarnings || []))];
            merged._pageVerifications = verifications;
            merged._learningChanges=results.flatMap(r=>r?.learning?.changes||[]);
            const headers = verifications.map(v=>v.header).filter(Boolean);
            if (headers.length) {
                const header = {items:[]};
                headers.forEach(h=>['supplier','customer','taxId','docTitle','docType','invoiceNumber','invoiceDateRaw','invoiceDate'].forEach(k=>{if(!header[k]&&h[k])header[k]=h[k];}));
                merged.verification = {header,status:verifications.every(v=>v.status!=='unavailable')?(verifications.some(v=>v.status==='conflict')?'conflict':'compared'):'unavailable',conflicts:[]};
            }
            merged.handwritingCheck={status:results.every(r=>r?.handwritingCheck?.status==='reported')?'reported':'not_reported'};
            return merged;
        }

        function scanVerificationMeta(parsed, meta) {
            const all=parsed._pageVerifications || [parsed.verification || {status:'unavailable',conflicts:[]}];
            meta.learningChanges=(parsed.learning?.changes||[]).concat(parsed._learningChanges||[]);
            meta.reviewWarnings=parsed._reviewWarnings || [];
            meta.pageVerifications=all;
            meta.independentComplete=all.length>0 && all.every(v=>(v.status==='compared'||v.status==='conflict')&&v.coverageComplete!==false);
            meta.handwritingReported=parsed.handwritingCheck?.status==='reported';
            meta.idContractIncomplete=all.some(v=>v.header?.idContract?.valid===false);
            meta.verificationConflicts=all.flatMap((v,i)=>(v.conflicts||[]).map(k=>'עמוד '+(i+1)+': '+({invoiceNumber:'מספר מסמך',invoiceDate:'תאריך',docType:'סוג מסמך',supplier:'מנפיק',customer:'לקוח',taxIds:'מזהי מנפיק',taxIdLabels:'תוויות ח.פ / ע.מ של המנפיק'}[k]||'פרט במסמך')));
            return meta;
        }

        function updateScanVerificationNotice() {
            const combinedNotice=document.getElementById('combinedScanNotice');
            if(!combinedNotice)return;
    const vm = currentScanMeta || {};
            const alerts=[...(vm.reviewWarnings || [])];
            if(!vm.independentComplete) alerts.push('האימות חלקי. בדוק מספר, תאריך וספק מול המקור.');
            if(vm.idContractIncomplete || vm.verificationConflicts?.some(x=>/מזהי|תוויות|מנפיק|לקוח/.test(x))) alerts.push('בדוק את פרטי הספק והמזהים מול המקור.');
            if(vm.learningChanges?.length) alerts.push('הוצע תיקון מתיקונים קודמים. בדוק אותו מול המקור.');
            const detail=[vm.independentComplete?'בוצעה קריאת כותרת נפרדת לכל עמוד; זו אינה בדיקה נוספת של הסכום.':'קריאת הכותרת אינה מלאה בכל העמודים.',
                vm.idContractIncomplete?'מזהי המנפיק לא התקבלו במבנה מלא.':'',
                vm.verificationConflicts?.length?'קריאות שונות: '+vm.verificationConflicts.join('; '):'',
                vm.learningChanges?.length?'תיקונים קודמים: '+vm.learningChanges.map(c=>String(c.before)+' → '+String(c.after)).join('; '):'',
                vm.handwritingReported?'בוצע חיפוש כתב יד; ייתכן שהוחמצו הערות.':'בדיקת כתב יד לא דווחה במלואה.'];
            combinedNotice.innerHTML='<div>'+esc(alerts.length?alerts.join(' '):'בדוק את הפרטים מול המקור לפני שמירה.')+'</div>'
                +'<details style="margin-top:4px;font-size:0.9em"><summary>פרטים נוספים</summary><div>'+detail.filter(Boolean).map(esc).join('<br>')+'</div></details>';

        }

        // ---- פיצול קובץ רב-מסמכי ----
        // הזיהוי כבר קורא כל עמוד בנפרד, ולכן הקיבוץ למסמכים לא דורש קריאות זיהוי נוספות.
        // זהות מסמך = מספר + ספק + סוג מסמך. מספר זהה עם ספק או סוג שונה אינו מתמזג.
        function splitPageNumber(r) { return String(r && r.invoiceNumber || '').replace(/\D/g, ''); }
        function splitPageSupplier(r) { return String(r && r.supplier || '').trim(); }
        function splitPageKind(r) {
            if (!r) return '';
            if (r.isCredit) return 'credit';
            const t = String(r.docType || r.documentType || '').toLowerCase();
            if (/deliver|תעוד|משלוח/.test(t)) return 'delivery';
            if (/invoice|חשבונ|זיכוי|credit|tax/.test(t)) return 'invoice';
            return '';
        }
        // מחזיר true/false כשאפשר להכריע אם שתי תוצאות הן אותו מסמך, null כשחסר מידע
        function sameSplitDoc(a, b) {
            const nA = splitPageNumber(a), nB = splitPageNumber(b);
            if (!nA || !nB) return null;
            if (nA !== nB) return false;
            const sA = splitPageSupplier(a), sB = splitPageSupplier(b);
            if (sA && sB && sA !== sB) return false;
            const kA = splitPageKind(a), kB = splitPageKind(b);
            if (kA && kB && kA !== kB) return false;
            return true;
        }
        // קיבוץ ראשוני. כל עמוד ללא מספר קריא (כולל עמוד ראשון) נרשם ב-ambiguous: שיוכו לא מוכרע -
        // המשתמש מכריע עבור כל עמוד כזה "המשך של הקודם" / "מסמך חדש" / "חלק מהבא" לפני שממשיכים.
        function groupScanPages(results) {
            const groups = [];
            const groupOf = [];
            const ambiguous = [];
            results.forEach((r, i) => {
                const num = splitPageNumber(r);
                if (!groups.length) {
                    groups.push({ pageIdxs: [i], ref: num ? r : null, hasUnnumbered: !num });
                    groupOf[i] = groups[0];
                    if (!num) ambiguous.push(i);
                    return;
                }
                const cur = groups[groups.length - 1];
                if (!num) { cur.pageIdxs.push(i); cur.hasUnnumbered = true; groupOf[i] = cur; ambiguous.push(i); return; }
                if (!cur.ref) { cur.ref = r; cur.pageIdxs.push(i); groupOf[i] = cur; return; }
                if (sameSplitDoc(cur.ref, r) === true) { cur.pageIdxs.push(i); groupOf[i] = cur; return; }
                groups.push({ pageIdxs: [i], ref: r, hasUnnumbered: false });
                groupOf[i] = groups[groups.length - 1];
            });
            return { groups, groupOf, ambiguous };
        }
        // קיבוץ סופי לפי החלטות המשתמש לכל עמוד ללא מספר: decisions[pageIdx] = 'continue' | 'new' | 'next'.
        // עמוד ממוספר שבא אחרי "מסמך חדש" שהמשתמש הכריז הוא מסמך בפני עצמו - אין מיזוג שקט לזהות אחרת.
        function regroupWithDecisions(results, decisions) {
            const groups = [];
            let pendingNext = null;   // עמודים ללא מספר שהוכרזו "חלק מהמסמך הבא" ומחכים לזהות העוקבת
            results.forEach((r, i) => {
                const num = splitPageNumber(r);
                if (!num) {
                    const d = decisions && decisions[String(i)];
                    if (d === 'new') { groups.push({ pageIdxs: [i], ref: null, hasUnnumbered: true }); pendingNext = null; return; }
                    if (d === 'next' || (!d && !groups.length && !pendingNext)) {
                        if (!pendingNext) pendingNext = { pageIdxs: [], ref: null, hasUnnumbered: true };
                        pendingNext.pageIdxs.push(i); return;
                    }
                    const cur = groups[groups.length - 1];
                    if (cur) { cur.pageIdxs.push(i); cur.hasUnnumbered = true; return; }
                    if (!pendingNext) pendingNext = { pageIdxs: [], ref: null, hasUnnumbered: true };
                    pendingNext.pageIdxs.push(i);
                    return;
                }
                if (pendingNext) {
                    const cur = groups[groups.length - 1];
                    if (cur && cur.ref && sameSplitDoc(cur.ref, r) === true) {
                        cur.pageIdxs.push(...pendingNext.pageIdxs, i);   // אותה זהות - הכל מסמך אחד
                    } else {
                        pendingNext.ref = r; pendingNext.pageIdxs.push(i);
                        groups.push(pendingNext);
                    }
                    pendingNext = null; return;
                }
                const cur = groups[groups.length - 1];
                if (cur && cur.ref && sameSplitDoc(cur.ref, r) === true) { cur.pageIdxs.push(i); return; }
                groups.push({ pageIdxs: [i], ref: r, hasUnnumbered: false });
            });
            if (pendingNext) groups.push(pendingNext);   // "חלק מהבא" בלי מסמך ממוספר עוקב - נשאר מסמך נפרד ללא מספר
            return groups;
        }
        function normKeyPart(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\//g, ''); }
        // מזהה יציב למסמך בפיצול: נגזר מזהות המסמך המלאה (מספר + ספק + סוג) ולא מסדר העיבוד -
        // אותו מספר אצל ספק אחר או בסוג מסמך אחר הוא מסמך אחר ולא דורס. בלי מספר - העמוד הראשון של המסמך.
        function splitDocKey(g, results) {
            const merged = (g && results) ? mergePageResults(g.pageIdxs.map(i => results[i])) : ((g && g.ref) || {});
            const n = splitPageNumber(merged);
            const base = n ? 'n' + n : 'p' + (((g && g.pageIdxs[0]) || 0) + 1);
            return base + '__s' + (normKeyPart(splitPageSupplier(merged)) || '-') + '__' + (splitPageKind(merged) || '-');
        }
        // בשמירה בתוך פיצול: המזהה נגזר מהזהות הסופית בטופס (אחרי עריכת המשתמש), כך שניסיון חוזר עם
        // אותן בחירות דורס את אותו מסמך. אם אותה זהות כבר נשמרה כמסמך אחר בסדרה - לא דורסים אותו.
        function applySplitSaveIdentity(number, supplier, kind) {
            if (editingInvoiceId || !splitScanState || !pendingInboxItem) return;
            const g = splitScanState.groups[splitScanState.idx];
            const n = String(number || '').replace(/\D/g, '');
            const base = n ? 'n' + n : 'p' + (((g && g.pageIdxs[0]) || 0) + 1);
            let cand = pendingInboxItem.id + '__' + base + '__s' + (normKeyPart(supplier) || '-') + '__' + (kind || '-');
            splitScanState.claimedIds = splitScanState.claimedIds || {};
            const owner = splitScanState.claimedIds[cand];
            if (owner !== undefined && owner !== splitScanState.idx) cand = cand + '__x' + ((g.pageIdxs[0] || 0) + 1);
            splitScanState.claimedIds[cand] = splitScanState.idx;
            pendingNewDocId = cand;
        }

        // מיפוי עמודי מקור -> רשומה שנשמרה, נשמר על פריט התור אחרי שמירה מוצלחת בלבד.
        // מאפשר המשך אחרי ביטול/רענון בלי ליצור רשומה כפולה לאותם עמודים, גם אם הזהות נערכה.
        // העמודים (במספרי הקובץ המקור) שנכללים בפועל בשמירה הנוכחית - רק המסומנים בבורר העמודים
        function splitSavedPageNumbers(group) {
            return group.pageIdxs.filter((p, j) => selectedScanPages[j] !== false).map(p => p + 1);
        }
        // בונה את עדכון הבעלות לשמירה הנוכחית; נכתב באותו batch אטומי עם רשומת המסמך עצמה -
        // או ששניהם נשמרים או שאף אחד, כך שכשל ברשת לא משאיר רשומה בלי בעלות (שהייתה מייצרת כפילות ב-retry)
        // עמודים שהמשתמש הוריד בכוונה מהבחירה (לא נעולים כי נשמרו כבר): נחשבים "דולגו בכוונה", לא "נשכחו"
        function splitSkippedPageNumbers(group) {
            return group.pageIdxs.filter((p, j) => selectedScanPages[j] === false && !lockedScanPages[j]).map(p => p + 1);
        }
        function splitOwnershipWrite(item, group, invoiceId, meta) {
            const owners = Object.assign({}, item.splitOwners || {});
            splitSavedPageNumbers(group).forEach(p => { owners[String(p)] = invoiceId; });
            const ownersMeta = Object.assign({}, item.splitOwnersMeta || {});
            ownersMeta[invoiceId] = meta;
            const skipped = Object.assign({}, item.splitSkipped || {});
            splitSkippedPageNumbers(group).forEach(p => { skipped[String(p)] = true; });
            Object.keys(owners).forEach(k => { delete skipped[k]; });
            return { splitOwners: owners, splitOwnersMeta: ownersMeta, splitSkipped: skipped };
        }
        function splitHandledMap(item, st) {
            const out = {};
            Object.keys(Object.assign({}, (st && st.sessionSkipped) || {}, (item && item.splitSkipped) || {})).forEach(k => { out[k] = 'skipped'; });
            Object.keys(Object.assign({}, (st && st.sessionOwners) || {}, (item && item.splitOwners) || {})).forEach(k => { out[k] = 'saved'; });
            return out;
        }
        // סגירת פריט התור מותרת רק כשכל עמוד מקור בקובץ נשמר באיזושהי רשומה - לא סתם "הגענו לקבוצה האחרונה"
        function splitAllPagesAccounted(item, st) {
            const h = splitHandledMap(item, st);
            return st.pages.every((_, i) => h[String(i + 1)]);
        }
        function splitUnaccountedPages(item, st) {
            const h = splitHandledMap(item, st);
            return st.pages.map((_, i) => i + 1).filter(p => !h[String(p)]);
        }
        // דילוג על מסמך שכבר נשמר: מתקדם למסמך הבא, ובסוף הסדרה סוגר את פריט התור
        async function advanceSplitSkip() { await advanceSplitReview('saved'); }
        // פותח רשומה קיימת לעריכה מתוך סדרת הפיצול (במקום ליצור רשומה חדשה לאותם עמודים)
        async function openExistingForSplitEdit(invoiceId) {
            let inv = monthlyInvoices.find(i => i.id === invoiceId) || monthlyIncome.find(i => i.id === invoiceId)
                || (typeof monthlyNotes !== 'undefined' ? monthlyNotes.find(i => i.id === invoiceId) : null);
            if (!inv) {
                try { const snap = await getDoc(doc(getInvoicesCollection(), invoiceId)); if (snap.exists()) inv = Object.assign({ id: invoiceId }, snap.data()); } catch (e) {}
            }
            if (!inv) {
                alert('הרשומה שנשמרה בעבר לא נמצאה - ייתכן שנמחקה. ממשיך לשמירה רגילה של המסמך.');
                return false;
            }
            editingInvoiceId = inv.id;
            scanMode = (inv.docType === 'income') ? 'income' : 'invoice';
            recognizedImageBase64 = null;
            currentScanMeta = null;
            openInvoiceConfirmForm(null, inv, itemsMismatchTotal(inv));
            if(splitScanState){document.getElementById('confirmFormTitle').innerText+=' (מסמך '+(splitScanState.idx+1)+' מתוך '+splitScanState.groups.length+')';renderSplitNavigation();}
            return true;
        }
        function splitGroupParts(g, results) {
            const merged = mergePageResults(g.pageIdxs.map(i => results[i]));
            const k = splitPageKind(merged) || splitPageKind(g.ref);
            const kind = k === 'credit' ? 'חשבונית זיכוי' : (k === 'delivery' ? 'תעודת משלוח' : 'חשבונית');
            const num = String(merged.invoiceNumber || '').trim();
            const sup = splitPageSupplier(merged);
            let amount = null;
            if (typeof merged.amount === 'number') amount = (merged.isCredit && merged.amount > 0) ? -Math.abs(merged.amount) : merged.amount;
            return { kind, num, sup, amount, pages: g.pageIdxs.map(i => i + 1), noNumber: !num };
        }
        // סיכום פיצול אינטראקטיבי: כל עמוד ללא מספר מחייב בחירה מפורשת ("המשך" / "מסמך חדש" / "חלק מהבא") -
        // אי אפשר להמשיך בלי להכריע כל עמוד כזה. ביטול = מילוי ידני, בלי מיזוג שקט.
        function showSplitSummary(results, splitInfo) {
            return new Promise((resolve) => {
                const decisions = {};
                const overlay = document.createElement('div');
                overlay.id = 'splitSummaryOverlay';
                overlay.style.cssText = 'position:fixed; inset:0; z-index:1100; background:rgba(0,0,0,.55); display:flex; align-items:center; justify-content:center; padding:12px;';
                document.body.appendChild(overlay);
                const done = (val) => { overlay.remove(); resolve(val); };
                const render = () => {
                    const groups = regroupWithDecisions(results, decisions);
                    const allDecided = splitInfo.ambiguous.every(i => decisions[String(i)]);
                    const rows = groups.map((g, gi) => {
                        const p = splitGroupParts(g, results);
                        const amtHtml = (p.amount === null) ? '' : ', <span dir="ltr">' + p.amount + ' ₪</span>';
                        const noNumNote = p.noNumber ? '<div style="font-size:0.75em; color:#b9770e;">ללא מספר שזוהה - יושלם ידנית במסך האישור.</div>' : '';
                        return '<div style="border:1px solid #ddd; border-radius:8px; padding:6px 8px; margin-bottom:6px; background:#fff;">'
                            + '<b>' + (gi + 1) + '. ' + esc(p.kind) + (p.num ? ' מספר ' + esc(p.num) : '') + (p.sup ? ', ' + esc(p.sup) : '') + amtHtml + '</b>'
                            + '<div style="font-size:0.8em; color:#555;">עמודים: ' + p.pages.join(', ') + '</div>' + noNumNote + '</div>';
                    }).join('');
                    const decisionRows = splitInfo.ambiguous.map(i => {
                        const chosen = decisions[String(i)] || '';
                        const hasPrev = i > 0;
                        const hasNext = results.slice(i + 1).some(r => splitPageNumber(r));
                        const opt = (val, label) => '<label style="display:flex; flex-direction:row; align-items:center; gap:8px; font-size:0.9em; margin-top:4px; padding:7px 8px; border:1px solid #f0d9bf; border-radius:8px; cursor:pointer;"><input type="radio" style="margin:0; width:18px; height:18px; flex:none;" name="splitDec' + i + '" value="' + val + '"' + (chosen === val ? ' checked' : '') + '><span>' + label + '</span></label>';
                        return '<div style="border:1px solid #e67e22; border-radius:8px; padding:6px 8px; margin-bottom:6px; background:#fff8f0;">'
                            + '<div style="font-size:0.85em; font-weight:600;">עמוד ' + (i + 1) + ' - לא נקרא מספר חשבונית. מה זה?</div>'
                            + (hasPrev ? opt('continue', 'המשך של המסמך הקודם') : '')
                            + opt('new', 'מסמך חדש')
                            + (hasNext ? opt('next', 'חלק מהמסמך הבא') : '')
                            + '</div>';
                    }).join('');
                    overlay.innerHTML = '<div style="background:#fff; width:100%; max-width:520px; max-height:85vh; overflow-y:auto; border-radius:12px; padding:14px; direction:rtl;">'
                        + '<div style="font-weight:700; margin-bottom:6px;" id="splitSummaryTitle">זוהו ' + groups.length + ' מסמכים נפרדים בקובץ</div>'
                        + '<div style="font-size:0.85em; color:#555; margin-bottom:8px;">כל מסמך ייפתח לאישור ושמירה בנפרד. הקובץ בתור ההמתנה לא ייסגר לפני שכל המסמכים טופלו.</div>'
                        + rows + decisionRows
                        + '<div style="display:flex; gap:8px; margin-top:10px;">'
                        + '<button id="splitSummaryOk" style="flex:1; background:#27ae60; color:#fff; border:none; border-radius:8px; padding:10px;"' + (allDecided ? '' : ' disabled') + '>המשך לאישור המסמכים</button>'
                        + '<button id="splitSummaryCancel" style="flex:1; background:#e74c3c; color:#fff; border:none; border-radius:8px; padding:10px;">ביטול</button>'
                        + '</div></div>';
                    splitInfo.ambiguous.forEach(i => {
                        overlay.querySelectorAll('input[name="splitDec' + i + '"]').forEach(radio => {
                            radio.onchange = () => { decisions[String(i)] = radio.value; render(); };
                        });
                    });
                    const okBtn = overlay.querySelector('#splitSummaryOk');
                    okBtn.style.opacity = allDecided ? '1' : '0.5';
                    okBtn.onclick = () => { if (splitInfo.ambiguous.every(i => decisions[String(i)])) done(regroupWithDecisions(results, decisions)); };
                    overlay.querySelector('#splitSummaryCancel').onclick = () => done(null);
                };
                render();
            });
        }

        let splitNavigationBusy = false;
        let restoringSplitDraft = false;
        const splitDraftFields = ['invoiceSupplierSelect', 'invoiceNumberInput', 'invoiceDateInput', 'invoiceAmountInput', 'invoicePaymentMethodInput', 'invoiceNotesInput', 'invoicePrintStatus'];
        function splitReviewState() {
            const st=splitScanState;
            if(st){st.reviewStatus ||= {};st.drafts ||= {};}
            return st;
        }
        function captureSplitDraft() {
            const st=splitReviewState();if(!st)return;
            st.drafts[st.idx]={creditMode:Boolean(document.getElementById('creditModeToggle')?.checked),values:Object.fromEntries(splitDraftFields.map(id=>[id,document.getElementById(id)?.value||''])),state:JSON.parse(JSON.stringify({scanMode,autoDetectedDocType,currentScanMeta,currentScanPages,currentScanResults,recognizedPageCount,selectedScanPages,lockedScanPages,currentScanThumbs,recognizedImageBase64,recognizedItemsList,recognizedChargesList,recognizedTaxIds,recognizedSubtotalBeforeVat,recognizedVatAmount,handwrittenNotesList,lastAutoAmount,editingInvoiceId,editingOriginalKind,editCropInvoice,pendingNewDocId,correctionRawSnapshot,confirmedIssuerCandidates,lastRecognizedSupplierRaw,lastRecognizedTaxId,initialSupplierSelection,initialDateSelection,initialTypeSelection})),
                displays:Object.fromEntries(['docTypeHint','supplierMatchHint','mismatchWarningBox','handwritingStatus'].map(id=>{const e=document.getElementById(id);return [id,{html:e?.innerHTML||'',style:e?.getAttribute('style')||'',className:e?.className||''}];}))};
        }
        function splitNavBusy(busy) {
            document.querySelectorAll('#splitReviewNav button,#splitReviewEnd button').forEach(b=>b.disabled=busy);
        }
        function renderSplitNavigation() {
            let box=document.getElementById('splitReviewNav');
            if(!box){box=document.createElement('div');box.id='splitReviewNav';box.style.cssText='border:1px solid #ccd8e5;border-radius:8px;padding:8px;margin:10px 0;background:#f0f5fb;';document.getElementById('confirmFormTitle').insertAdjacentElement('afterend',box);}
            box.hidden=!splitScanState;
            if(!splitScanState)return;
            const st=splitReviewState();
            box.innerHTML='<div style="font-size:0.85em">מסמך '+(st.idx+1)+' מתוך '+st.groups.length+' · דילוג אינו שמירה</div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" id="splitSkipNext" style="margin:0;background:#396b9b">דלג לבאה</button><button type="button" id="splitReviewList" style="margin:0;background:#647887">חזרה למסמכים</button></div><div style="font-size:0.75em;margin-top:5px">טיוטות זמינות רק במסך הפתוח. יציאה או רענון לא שומרים אותן.</div>';
            const grouping=document.createElement('details');grouping.id='splitGroupingDetails';grouping.style.cssText='margin-top:8px;font-size:0.85em';
            const summary=document.createElement('summary');summary.textContent='פירוט המסמכים והעמודים בקובץ';grouping.appendChild(summary);
            st.groups.forEach((g,i)=>{const p=splitGroupParts(g,st.results);const row=document.createElement('div');row.style.marginTop='6px';
                row.appendChild(document.createTextNode((i+1)+'. '+p.kind+(p.num?' מספר '+p.num:'')+(p.sup?', '+p.sup:'')));
                if(p.amount!==null){row.appendChild(document.createTextNode(', '));const amount=document.createElement('bdi');amount.dir='ltr';amount.textContent=p.amount+' ₪';row.appendChild(amount);}
                const pages=document.createElement('div');pages.style.cssText='font-size:0.9em;color:#555';pages.textContent='עמודים: '+p.pages.join(', ');row.appendChild(pages);grouping.appendChild(row);
            });
            box.appendChild(grouping);
            box.querySelector('#splitSkipNext').onclick=()=>navigateSplitReview(false);
            box.querySelector('#splitReviewList').onclick=()=>navigateSplitReview(true);
            splitNavBusy(splitNavigationBusy);
        }
        async function navigateSplitReview(toList) {
            if(recognitionBusy()||splitNavigationBusy||!splitScanState)return;
            splitNavigationBusy=true;splitNavBusy(true);
            try{await scanPreviewPromise;captureSplitDraft();const st=splitReviewState();st.reviewStatus[st.idx]='deferred';
                if(toList)showSplitReviewEnd();else await advanceSplitReview('deferred');
            }finally{splitNavigationBusy=false;splitNavBusy(false);}
        }
        async function restoreSplitDraft(d) {
            restoringSplitDraft=true;
            try {
                scanMode=d.state.scanMode;
                autoDetectedDocType=d.state.autoDetectedDocType;
                currentScanMeta=d.state.currentScanMeta;
                currentScanPages=d.state.currentScanPages;
                currentScanResults=d.state.currentScanResults;
                recognizedPageCount=d.state.recognizedPageCount;
                selectedScanPages=d.state.selectedScanPages;
                lockedScanPages=d.state.lockedScanPages;
                currentScanThumbs=d.state.currentScanThumbs;
                recognizedImageBase64=d.state.recognizedImageBase64;
                recognizedItemsList=d.state.recognizedItemsList;
                recognizedChargesList=d.state.recognizedChargesList;
                recognizedTaxIds=d.state.recognizedTaxIds;
                recognizedSubtotalBeforeVat=d.state.recognizedSubtotalBeforeVat;
                recognizedVatAmount=d.state.recognizedVatAmount;
                handwrittenNotesList=d.state.handwrittenNotesList;
                lastAutoAmount=d.state.lastAutoAmount;
                editingInvoiceId=d.state.editingInvoiceId;
                editingOriginalKind=d.state.editingOriginalKind;
                editCropInvoice=d.state.editCropInvoice;
                pendingNewDocId=d.state.pendingNewDocId;
                correctionRawSnapshot=d.state.correctionRawSnapshot;
                confirmedIssuerCandidates=d.state.confirmedIssuerCandidates;
                lastRecognizedSupplierRaw=d.state.lastRecognizedSupplierRaw;
                lastRecognizedTaxId=d.state.lastRecognizedTaxId;
                initialSupplierSelection=d.state.initialSupplierSelection;
                initialDateSelection=d.state.initialDateSelection;
                initialTypeSelection=d.state.initialTypeSelection;
                // Rebuild controls for this document, without supplier prompts or duplicate alerts.
                const recognized={...correctionRawSnapshot,supplier:d.values.invoiceSupplierSelect,invoiceNumber:d.values.invoiceNumberInput,invoiceDate:d.values.invoiceDateInput,amount:parseInvoiceAmountValue(d.values.invoiceAmountInput),items:recognizedItemsList,charges:recognizedChargesList,taxIds:recognizedTaxIds,subtotalBeforeVat:recognizedSubtotalBeforeVat,vatAmount:recognizedVatAmount,handwrittenNotes:handwrittenNotesList};
                const existing=editingInvoiceId?{...editCropInvoice,...recognized,id:editingInvoiceId,docType:scanMode==='delivery'?'delivery_note':scanMode}:null;
                openInvoiceConfirmForm(recognized,existing,false);
                if (d.creditMode !== undefined) setCreditMode(d.creditMode === true);
                scanMode=d.state.scanMode;
                autoDetectedDocType=d.state.autoDetectedDocType;
                currentScanMeta=d.state.currentScanMeta;
                currentScanPages=d.state.currentScanPages;
                currentScanResults=d.state.currentScanResults;
                recognizedPageCount=d.state.recognizedPageCount;
                selectedScanPages=d.state.selectedScanPages;
                lockedScanPages=d.state.lockedScanPages;
                currentScanThumbs=d.state.currentScanThumbs;
                recognizedImageBase64=d.state.recognizedImageBase64;
                recognizedItemsList=d.state.recognizedItemsList;
                recognizedChargesList=d.state.recognizedChargesList;
                recognizedTaxIds=d.state.recognizedTaxIds;
                recognizedSubtotalBeforeVat=d.state.recognizedSubtotalBeforeVat;
                recognizedVatAmount=d.state.recognizedVatAmount;
                handwrittenNotesList=d.state.handwrittenNotesList;
                lastAutoAmount=d.state.lastAutoAmount;
                editingInvoiceId=d.state.editingInvoiceId;
                editingOriginalKind=d.state.editingOriginalKind;
                editCropInvoice=d.state.editCropInvoice;
                pendingNewDocId=d.state.pendingNewDocId;
                correctionRawSnapshot=d.state.correctionRawSnapshot;
                confirmedIssuerCandidates=d.state.confirmedIssuerCandidates;
                lastRecognizedSupplierRaw=d.state.lastRecognizedSupplierRaw;
                lastRecognizedTaxId=d.state.lastRecognizedTaxId;
                initialSupplierSelection=d.state.initialSupplierSelection;
                initialDateSelection=d.state.initialDateSelection;
                initialTypeSelection=d.state.initialTypeSelection;
                applyDocTypeUI();renderSupplierSelect();
                splitDraftFields.forEach(id=>{const e=document.getElementById(id);if(!e)return;const v=d.values[id];if(e.tagName==='SELECT' && v && !Array.from(e.options).some(o=>o.value===v)){const o=document.createElement('option');o.value=v;o.textContent=v;e.appendChild(o);}e.value=v;});
                Object.entries(d.displays).forEach(([id,x])=>{const e=document.getElementById(id);if(e){e.innerHTML=x.html;e.className=x.className;e.setAttribute('style',x.style);}});
                if(editingInvoiceId&&editCropInvoice)renderEditImageWrap(editCropInvoice);else renderScanPreviewWrap();
                renderPageSelector();renderHandwrittenBox();refreshDateHint();refreshNumberHint();updateScanVerificationNotice();
                const cb=document.getElementById('confirmSupplierTaxLearning');if(cb)cb.checked=false;
                document.getElementById('confirmFormTitle').innerText+=' (מסמך '+(splitScanState.idx+1)+' מתוך '+splitScanState.groups.length+')';
                renderScanSupplierAction(Boolean(editingInvoiceId));
                scanPreviewPromise=Promise.resolve();renderSplitNavigation();
            } finally {restoringSplitDraft=false;}
        }
        function rememberStandaloneSplitSave(id,meta) {
            if(!splitScanState||pendingInboxItem)return;
            const st=splitScanState;st.sessionOwners ||= {};st.sessionOwnersMeta ||= {};
            splitSavedPageNumbers(st.groups[st.idx]).forEach(p=>st.sessionOwners[String(p)]=id);
            st.sessionSkipped ||= {};splitSkippedPageNumbers(st.groups[st.idx]).forEach(p=>{st.sessionSkipped[String(p)]=true;});
            st.sessionOwnersMeta[id]=meta;
        }
        async function advanceSplitReview(status) {
            const st=splitReviewState();if(!st)return;
            if(status==='saved'){
                const handled=splitHandledMap(pendingInboxItem,st);
                const complete=st.groups[st.idx].pageIdxs.every(p=>handled[String(p+1)]);
                st.reviewStatus[st.idx]=complete?'saved':'deferred';
                // A partial save must reopen from original page ownership, never a stale full-amount draft.
                delete st.drafts[st.idx];
            }else st.reviewStatus[st.idx]=status;
            const next=st.groups.findIndex((_,i)=>i>st.idx&&!st.reviewStatus[i]);
            if(next>=0){st.idx=next;await presentSplitDocument();}else showSplitReviewEnd();
        }
        function showSplitReviewEnd() {
            const st=splitReviewState();if(!st)return;
            document.getElementById('invoiceConfirmForm').classList.add('hidden');
            document.getElementById('splitReviewEnd')?.remove();
            const box=document.createElement('div');box.id='splitReviewEnd';box.style.cssText='position:fixed;inset:0;z-index:1001;background:#0008;display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl';
            const saved=Object.values(st.reviewStatus).filter(x=>x==='saved').length;
            const remaining=st.groups.map((_,i)=>i).filter(i=>st.reviewStatus[i]!=='saved');
            const unacc=splitUnaccountedPages(pendingInboxItem,st);
            box.innerHTML='<div style="background:white;border-radius:12px;padding:16px;max-width:520px;width:100%;max-height:85vh;overflow:auto"><h3>בדיקת המסמכים</h3><p>'+saved+' מתוך '+st.groups.length+' מסמכים נשמרו. '+(remaining.length?remaining.length+' עוד לא נשמרו.':'הכול טופל.')+'</p>'+(unacc.length?'<p>עמודים שלא נשמרו: '+unacc.join(', ')+'. אם הם לא נחוצים, לחץ על הכפתור הירוק כדי לסיים.</p>':'')+'<div id="splitSkipRest"></div><div id="splitReturnChoices"></div><p style="font-size:0.85em">טיוטות זמינות רק כל עוד המסך פתוח. יציאה או רענון לא שומרים אותן. דילוג לא מאשר מסמך.</p><button type="button" id="splitReviewExit" style="background:#647887">'+(remaining.length?'סיים לעת עתה':'סיום')+'</button></div>';
            remaining.forEach(i=>{const b=document.createElement('button');b.type='button';const info=splitGroupParts(st.groups[i],st.results);b.textContent='חזור לבדיקה: מסמך '+(i+1)+(info.num?' · '+info.num:'')+(st.reviewStatus[i]==='deferred'?' (דולג)':'');b.onclick=async()=>{if(splitNavigationBusy)return;splitNavigationBusy=true;splitNavBusy(true);try{box.remove();st.idx=i;await presentSplitDocument();}finally{splitNavigationBusy=false;splitNavBusy(false);}};box.querySelector('#splitReturnChoices').appendChild(b);});
            if(unacc.length&&pendingInboxItem){const sb=document.createElement('button');sb.type='button';sb.style.background='#2e7d32';sb.textContent='סיום - העמודים שלא נשמרו לא נחוצים';
                sb.onclick=async()=>{if(splitNavigationBusy)return;splitNavigationBusy=true;splitNavBusy(true);try{
                    if(!await appConfirm('עמודים '+unacc.join(', ')+' לא יישמרו ולא יופיעו בשום חשבונית. הקובץ יצא מההמתנה. לסיים?'))return;
                    const sk=Object.assign({},pendingInboxItem.splitSkipped||{});unacc.forEach(p=>{sk[String(p)]=true;});
                    await setDoc(doc(inboxCol(),pendingInboxItem.id),{splitSkipped:sk,status:'approved',approvedAt:new Date().toISOString()},{merge:true});
                    pendingInboxItem.splitSkipped=sk;box.remove();splitScanState=null;finishCancelInvoiceEntry();
                }catch(e){alert('לא ניתן לסיים כרגע. המסמכים נשארו לבדיקה: '+e.message);}
                finally{splitNavigationBusy=false;splitNavBusy(false);}};
                box.querySelector('#splitSkipRest').appendChild(sb);}
            box.querySelector('#splitReviewExit').onclick=async()=>{if(splitNavigationBusy)return;splitNavigationBusy=true;splitNavBusy(true);try{if(remaining.length&&!await appConfirm('יציאה תמחק את הטיוטות שלא נשמרו במסך הזה. '+(pendingInboxItem?'הקובץ המקורי יישאר בהמתנה; פתיחתו מחדש תפעיל זיהוי חדש.':'רשומות שכבר נשמרו לא יימחקו; תוצאות הזיהוי שלא נשמרו יאבדו.')+' לצאת?'))return;
                if(!remaining.length&&pendingInboxItem&&splitAllPagesAccounted(pendingInboxItem,st)){await setDoc(doc(inboxCol(),pendingInboxItem.id),{status:'approved',approvedAt:new Date().toISOString()},{merge:true});}
                box.remove();splitScanState=null;finishCancelInvoiceEntry();
            }catch(e){alert('לא ניתן לסיים כרגע. המסמכים נשארו לבדיקה: '+e.message);}
            finally{splitNavigationBusy=false;splitNavBusy(false);}};
            document.body.appendChild(box);splitNavBusy(splitNavigationBusy);
        }

        // פותח את מסך האישור של המסמך הנוכחי בסדרת הפיצול (בלי קריאות זיהוי חדשות - משתמש בתוצאות הקיימות)
        async function presentSplitDocument() {
            const st = splitScanState;
            if (!st) return;
            const draft=splitReviewState().drafts[st.idx];
            if(draft){await restoreSplitDraft(draft);return;}
            const g = st.groups[st.idx];
            // עמודים שכבר נשמרו בעבר (גם אם הזהות נערכה ביד): לא יוצרים רשומה כפולה.
            // המיפוי נשמר על פריט התור ולכן שורד ביטול/רענון.
            // מסמך שכולו שמור: מציעים עריכה של הרשומה הקיימת או דילוג.
            // מסמך מעורב (חלק שמור חלק לא): אין דילוג - עריכה של הקיימת, או המשך לשמירת העמודים החדשים בלבד.
            const owners = (pendingInboxItem && pendingInboxItem.splitOwners) || st.sessionOwners || {};
            const ownerOf = p => owners[String(p + 1)];
            const ownerIds = [...new Set(g.pageIdxs.map(ownerOf).filter(Boolean))];
            if (ownerIds.length) {
                const first = ownerIds[0];
                const meta = (((pendingInboxItem?.splitOwnersMeta || st.sessionOwnersMeta) || {})[first]) || {};
                const pagesText = g.pageIdxs.map(p => p + 1).join(', ');
                const unowned = g.pageIdxs.filter(p => !ownerOf(p));
                const what = (meta.number ? ' מספר ' + meta.number : '') + (meta.supplier ? ' של ' + meta.supplier : '');
                let msg;
                if (!unowned.length && ownerIds.length === 1) {
                    msg = 'המסמך הזה (עמודים ' + pagesText + ') כבר נשמר בעבר כמסמך' + what + '.\nלערוך את הרשומה הקיימת?\n(ביטול = דילוג, בלי ליצור רשומה כפולה)';
                    if (await appConfirm(msg)) { if (await openExistingForSplitEdit(first)) return; }
                    else { await advanceSplitSkip(); return; }
                } else if (!unowned.length) {
                    msg = 'העמודים האלה (' + pagesText + ') כבר נשמרו בכמה רשומות נפרדות מהקובץ הזה.\nלערוך את הרשומה הראשונה (' + what + ')?\n(ביטול = דילוג, בלי ליצור רשומה כפולה)';
                    if (await appConfirm(msg)) { if (await openExistingForSplitEdit(first)) return; }
                    else { await advanceSplitSkip(); return; }
                } else {
                    const ownedText = g.pageIdxs.filter(p => ownerOf(p)).map(p => p + 1).join(', ');
                    msg = 'שים לב: עמודים ' + ownedText + ' כבר נשמרו בעבר כמסמך' + what + ', ועמודים ' + unowned.map(p => p + 1).join(', ') + ' עוד לא נשמרו.\nלערוך את הרשומה הקיימת?\n(ביטול = המשך לשמירת העמודים שטרם נשמרו בלבד - העמודים השמורים יסומנו כלא נבחרים)';
                    if (await appConfirm(msg)) { if (await openExistingForSplitEdit(first)) return; }
                }
            }
            const subPages = g.pageIdxs.map(i => st.pages[i]);
            const subResults = g.pageIdxs.map(i => st.results[i]);
            // במסמך מעורב (חלק מהעמודים כבר נשמרו): הזהות, הסכומים והפריטים נגזרים רק מהעמודים שטרם נשמרו -
            // אחרת נתונים כספיים של עמוד שמור היו נספרים פעמיים בשתי רשומות
            const keepJ = g.pageIdxs.map((p, j) => owners[String(p + 1)] ? -1 : j).filter(j => j >= 0);
            const parsed = mergePageResults((keepJ.length ? keepJ : g.pageIdxs.map((_, j) => j)).map(j => subResults[j]));
            if (parsed.isCredit && parsed.amount > 0) parsed.amount = -Math.abs(parsed.amount);
            parsed._learningOriginal=JSON.parse(JSON.stringify(parsed));
            await ensureDatePrefs();
            const meta = scanVerificationMeta(parsed, reconcileHeader(parsed, parsed.verification?.header || null));
            meta.handwritingField = Array.isArray(parsed.handwrittenNotes);
            currentScanMeta = meta;
            currentScanPages = subPages.slice();
            currentScanResults = subResults.slice();
            recognizedPageCount = subPages.length;
            // scanPreviewPromise עודכן למסמך הנוכחי - השמירה ממתינה לו (ולא לבנייה של מסמך קודם)
            scanPreviewPromise = (async () => { recognizedImageBase64 = await buildScanPreview(subPages); })();
            await scanPreviewPromise;
            await initPageSelection(subPages);
            const ownedSel = g.pageIdxs.map((p, j) => owners[String(p + 1)] ? j : -1).filter(j => j >= 0);
            if (ownedSel.length) {
                ownedSel.forEach(j => { selectedScanPages[j] = false; lockedScanPages[j] = true; });
                scanPreviewPromise = rebuildScanPreview();
                await scanPreviewPromise;
                showToast('עמודים שכבר נשמרו הוסרו מהבחירה - יישמרו רק העמודים שטרם נשמרו.');
            }
            lastAutoAmount = (typeof parsed.amount === 'number') ? parsed.amount : null;
            const det = detectDocType(parsed);
            scanMode = det.type;
            autoDetectedDocType = det;
            openInvoiceConfirmForm(parsed, null, itemsMismatchTotal(parsed));
            const formTitle = document.getElementById('confirmFormTitle');
            if (formTitle && st.groups.length > 1) formTitle.innerText += ' (מסמך ' + (st.idx + 1) + ' מתוך ' + st.groups.length + ')';
            renderSplitNavigation();
        }

        // Keep exact scan-page geometry alongside its generated image until upload completes.
        const scanPrintLayouts = new Map();
        function rememberPrintLayout(image, layout) {
            scanPrintLayouts.set(image, layout);
            while (scanPrintLayouts.size > 4) scanPrintLayouts.delete(scanPrintLayouts.keys().next().value);
            return image;
        }

        // תמונת תצוגה מקדימה: עמוד אחד כמו שהוא, או כל העמודים מודבקים אנכית
        async function buildScanPreview(pages) {
            if (pages.length === 1) return `data:image/jpeg;base64,${pages[0]}`;
            const imgs = await Promise.all(pages.map(b64 => new Promise((resolve, reject) => {
                const im = new Image();
                im.onload = () => resolve(im);
                im.onerror = reject;
                im.src = `data:image/jpeg;base64,${b64}`;
            })));
            const W = pages.length > 3 ? 600 : 800;   // הרבה עמודים = תמונת תצוגה קטנה יותר (חוסך אחסון ורשת)
            const GAP = 6;
            const heights = imgs.map(im => Math.round(im.height * W / im.width));
            const canvas = document.createElement('canvas');
            canvas.width = W;
            canvas.height = heights.reduce((a, b) => a + b, 0) + GAP * (imgs.length - 1);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ccc';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            let y = 0;
            imgs.forEach((im, i) => {
                ctx.drawImage(im, 0, y, W, heights[i]);
                y += heights[i] + GAP;
            });
            let row = 0;
            const regions = heights.map(h => { const r = { y: row, h }; row += h + GAP; return r; });
            return rememberPrintLayout(canvas.toDataURL('image/jpeg', 0.7), { v: 1, w: W, h: canvas.height, regions });
        }

        // פונקציה משותפת: מקבלת רשימת עמודים (base64 בלי הפריפיקס data:) ושולחת כל עמוד לזיהוי AI
        // דרך ה-Cloud Function, ואז מאחדת. משמשת גם חשבוניות וגם תעודות משלוח (לפי scanMode).
        async function processScanPages(pages,flow){return runRecognitionFlow(false,flow,owned=>processScanPagesOwned(pages,owned));}
        async function processScanPagesOwned(pages,flow) {
            if (!RECOGNIZE_FUNCTION_URL || RECOGNIZE_FUNCTION_URL.includes('REGION-PROJECT')) {
                alert("זיהוי חכם עדיין לא מחובר: יש לפרוס את ה-Cloud Function ולעדכן את RECOGNIZE_FUNCTION_URL בקוד.");
                return;
            }
            if (!pages || pages.length === 0) return;
            splitScanState = null;

            const recognizingEl = document.getElementById('invoiceRecognizing');
            const confirmForm = document.getElementById('invoiceConfirmForm');
            if (!recognizingEl.dataset.baseText) recognizingEl.dataset.baseText = recognizingEl.innerText;
            confirmForm.classList.add('hidden');
            recognizingEl.classList.remove('hidden');
            setRecognitionControlsDisabled(true);


            try {
                previewBuildToken++;   // מבטל בנייה ישנה של תצוגה שעדיין רצה
                currentScanPages = []; currentScanResults = [];
                selectedScanPages = []; currentScanThumbs = [];
                recognizedPageCount = pages.length;
                recognizedImageBase64 = await buildScanPreview(pages);

                recognizingEl.innerText = `⏳ מעבד ${pages.length} עמודים בבקשה מאוחדת אחת...`;
                const results = await recognizePages(pages,flow);
                if(!recognitionCurrent(flow))return;

                // פיצול: מספרי מסמך שונים בין העמודים = מסמכים נפרדים, כל אחד מאושר ונשמר בנפרד.
                // כל עמוד שהזהות שלו לא נקראה (כל עמוד ללא מספר) פותח את מסך ההכרעה - אין שיוך שקט בשום צורה.
                const splitInfo = (pages.length > 1) ? groupScanPages(results) : null;
                const splitNeeded = splitInfo && (splitInfo.groups.length > 1 || splitInfo.ambiguous.length > 0);
                if (splitNeeded) {
                    const decidedGroups = splitInfo.ambiguous.length ? await showSplitSummary(results, splitInfo) : splitInfo.groups;
                    if (decidedGroups) {
                        splitScanState = { groups: decidedGroups, pages: pages.slice(), results: results.slice(), idx: 0 };
                        await presentSplitDocument();
                    } else {
                        openInvoiceConfirmForm(null, null);   // ביטול הפיצול - מילוי ידני בלבד, בלי מיזוג שקט
                    }
                    return;
                }
                const parsed = (pages.length === 1) ? results[0] : mergePageResults(results);
                if (parsed.isCredit && parsed.amount > 0) {
                    parsed.amount = -Math.abs(parsed.amount);
                }

                // The capped server pipeline supplies a separately read header for every page.
                const hdrParsed = parsed.verification?.header || null;

                parsed._learningOriginal=JSON.parse(JSON.stringify(parsed));
                await ensureDatePrefs();
                const meta = scanVerificationMeta(parsed, reconcileHeader(parsed, hdrParsed));
                meta.handwritingField = Array.isArray(parsed.handwrittenNotes);
                let det = detectDocType(parsed);
                if (hdrParsed && !meta.idContractIncomplete && meta.independentComplete) {
                    const dh = detectDocType(hdrParsed);
                    if (dh.type !== det.type) {
                        // כותרת המסמך היא האינדיקציה החזקה - אם היא חד-משמעית, היא קובעת; בכל מקרה מבקשים בדיקה
                        det = { type: dh.sure ? dh.type : det.type, sure: false, conflict: true };
                        meta.typeConflict = true;
                    }
                }
                if(parsed.learning?.changes?.some(c=>c.field==='docType')) det={type:detectDocType(parsed).type,sure:false,conflict:true};
                const rawFull = String(parsed.docType || parsed.documentType || '').trim();
                const rawHdr = hdrParsed ? String(hdrParsed.docType || hdrParsed.documentType || '').trim() : '';
                meta.docTypeNote = (!rawFull && !rawHdr)
                    ? 'השרת לא החזיר סוג מסמך - הסוג נוחש לפי פריטים ואמצעי תשלום בלבד.'
                    : `השרת החזיר: ${rawFull || '—'} בקריאה המאוחדת${parsed.docTitle ? ' | כותרת מודפסת: "' + parsed.docTitle + '"' : ''}. ${meta.independentComplete ? 'בוצעה השוואה עצמאית; יש לבדוק מול המקור.' : 'ההשוואה העצמאית חסרה בחלק מהעמודים.'}`;
                currentScanMeta = meta;
                currentScanPages = pages.slice();
                currentScanResults = results.slice();
                await initPageSelection(pages);   // כל העמודים מסומנים כברירת מחדל
                lastAutoAmount = (typeof parsed.amount === 'number') ? parsed.amount : null;
                scanMode = det.type;
                autoDetectedDocType = det;
                openInvoiceConfirmForm(parsed, null, itemsMismatchTotal(parsed));
            } catch (err) {
                if(!recognitionCurrent(flow))return;
                recognitionError(flow,'הזיהוי לא הושלם: ' + err.message + '\nלא בוצע ניסיון נוסף. אפשר למלא ידנית.');
                openInvoiceConfirmForm(null, null);
            } finally {
                recognizingEl.innerText = recognizingEl.dataset.baseText;
                recognizingEl.classList.add('hidden');
                setRecognitionControlsDisabled(false);
            }

        }

        // פותח את החשבונית שנסרקה כרגע במסך מלא (נסגר בכפתור "סגור")
        window.openScannedPreview = function() {
            if (recognizedImageBase64 && window.openImageViewer) window.openImageViewer(recognizedImageBase64);
        };

        // ---- חיתוך ידני: סימון 4 פינות על התמונה הסרוקה, גזירה ויישור פרספקטיבה ----
        // fallback לכשהחיתוך האוטומטי לא מצליח (רקע בהיר הדומה לנייר). הגזירה תמיד לפי סימון
        // המשתמש בלבד - אין כאן זיהוי אוטומטי שעלול לגזור תוכן בטעות.
        let cropState = null;   // { img, mode:'page'|'preview'|'edit', pageIdx, scale, quad:[[x,y]x4] בקואורדינטות הקנבס, dragIdx }
        let editCropInvoice = null;   // חשבונית קיימת בעריכה - החיתוך הידני חל על התמונה השמורה שלה ומעלה אותה מחדש

        function defaultCropQuad(w, h) {
            const mx = w * 0.08, my = h * 0.06;
            return [[mx, my], [w - mx, my], [w - mx, h - my], [mx, h - my]];
        }

        function layoutCropCanvas() {
            const st = cropState; if (!st) return;
            const canvas = document.getElementById('cropModalCanvas');
            const availW = Math.min(window.innerWidth - 16, 600);
            const availH = window.innerHeight - 150;
            st.scale = Math.min(availW / st.img.width, availH / st.img.height, 1);
            canvas.width = Math.max(1, Math.round(st.img.width * st.scale));
            canvas.height = Math.max(1, Math.round(st.img.height * st.scale));
            if (!st.quad) st.quad = defaultCropQuad(canvas.width, canvas.height);
            drawCropCanvas();
        }

        function drawCropCanvas() {
            const st = cropState; if (!st) return;
            const canvas = document.getElementById('cropModalCanvas');
            const ctx = canvas.getContext('2d');
            ctx.drawImage(st.img, 0, 0, canvas.width, canvas.height);
            const q = st.quad;
            // עמעום האזור שמחוץ למרובע
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.rect(0, 0, canvas.width, canvas.height);
            ctx.moveTo(q[0][0], q[0][1]);
            for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]);
            ctx.closePath();
            ctx.fill('evenodd');
            ctx.restore();
            // מסגרת המרובע
            ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(q[0][0], q[0][1]);
            for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]);
            ctx.closePath();
            ctx.stroke();
            // ידיות הפינות
            for (const p of q) {
                ctx.beginPath(); ctx.arc(p[0], p[1], 13, 0, Math.PI * 2);
                ctx.fillStyle = '#ffffff'; ctx.fill();
                ctx.lineWidth = 3; ctx.strokeStyle = '#2ecc71'; ctx.stroke();
            }
        }

        function cropCanvasPos(ev) {
            const canvas = document.getElementById('cropModalCanvas');
            const r = canvas.getBoundingClientRect();
            // אם ה-CSS מכווץ את הקנבס על המסך (max-width/max-height), מתרגמים לקואורדינטות הקנבס האמיתיות
            const sx = canvas.width / (r.width || 1), sy = canvas.height / (r.height || 1);
            return [(ev.clientX - r.left) * sx, (ev.clientY - r.top) * sy];
        }

        function bindCropCanvasEvents() {
            const canvas = document.getElementById('cropModalCanvas');
            if (canvas.dataset.bound) return;
            canvas.dataset.bound = '1';
            canvas.addEventListener('pointerdown', (ev) => {
                const st = cropState; if (!st) return;
                const [x, y] = cropCanvasPos(ev);
                let best = -1, bestD = 44;   // רדיוס תפיסה נדיב לאצבע
                st.quad.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bestD) { bestD = d; best = i; } });
                if (best >= 0) { st.dragIdx = best; try { canvas.setPointerCapture(ev.pointerId); } catch (e) {} ev.preventDefault(); }
            });
            canvas.addEventListener('pointermove', (ev) => {
                const st = cropState; if (!st || st.dragIdx == null) return;
                const canvas2 = document.getElementById('cropModalCanvas');
                const [x, y] = cropCanvasPos(ev);
                st.quad[st.dragIdx] = [Math.max(0, Math.min(canvas2.width, x)), Math.max(0, Math.min(canvas2.height, y))];
                drawCropCanvas();
                ev.preventDefault();
            });
            const drop = () => { const st = cropState; if (st) st.dragIdx = null; };
            canvas.addEventListener('pointerup', drop);
            canvas.addEventListener('pointercancel', drop);
        }

        // טוען תמונה לקנבס החיתוך. התמונה השמורה מוצגת במסך העריכה גם בלי CORS, אבל לחיתוך
        // (ציור על קנבס וקריאת פיקסלים) חייבים תמונה "נקייה". לכן טוענים קודם ב-fetch עם
        // cache-bust ייחודי + no-store: בקשה טרייה לגמרי, שלא תלויה במה שיש במטמון הדפדפן
        // (טעינת <img> רגילה במסך העריכה שומרת את התמונה במטמון בלי מצב CORS, ובחלק מהמכשירים
        // אותה רשומת מטמון מפילה את טעינת ה-CORS של החיתוך). את ה-blob הורד הופכים ל-objectURL
        // מקומי - same-origin, כך שהקנבס אף פעם לא "נכתם". אם ה-fetch נכשל, ניסיון גיבוי:
        // טעינת <img crossOrigin> רגילה על אותה כתובת עם ה-cache-bust.
        // טוען את תמונת החשבונית דרך פונקציית הפרוקסי בצד שרת (מאומת ב-ID token כמו שאר
        // הפונקציות). מחלץ את נתיב האובייקט מתוך כתובת ההורדה הרגילה של Firebase Storage.
        async function loadViaImageProxy(url) {
            const m = /\/o\/([^?]+)/.exec(url);
            if (!m) throw new Error('no storage path in URL');
            const path = decodeURIComponent(m[1]);
            let tok = '';
            try { await fbAuth.authStateReady(); tok = fbAuth.currentUser ? await fbAuth.currentUser.getIdToken() : ''; } catch (e) {}
            const r = await fetch(INVOICE_IMAGE_PROXY_URL + '?path=' + encodeURIComponent(path), {
                headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store'
            });
            if (!r.ok) throw new Error('proxy HTTP ' + r.status);
            const blob = await r.blob();
            if (!blob.size) throw new Error('proxy empty');
            return loadCropImgEl(URL.createObjectURL(blob));
        }

        async function loadSavedImageForCrop(url) {
            const bust = url + (url.includes('?') ? '&' : '?') + 'cropcb=' + Date.now();
            const diag = [];   // אבחון קצר שמוצג למשתמש בהודעת השגיאה - מגלה את הגורם האמיתי בצילום מסך
            try {
                const r = await fetch(bust, { mode: 'cors', credentials: 'omit', cache: 'no-store' });
                if (!r.ok) throw new Error('HTTP ' + r.status);
                const blob = await r.blob();
                if (!blob.size) throw new Error('empty response');
                return await loadCropImgEl(URL.createObjectURL(blob));
            } catch (e) {
                diag.push('fetch: ' + ((e && e.message) || e));
                console.warn('crop image fetch failed, trying image proxy', e);
            }
            // נתיב גיבוי דרך פונקציית הפרוקסי (אותו שרת ענן של זיהוי ה-AI). מועיל כשהמכשיר
            // חוסם בקשות CORS ישירות ל-Firebase Storage - הפרוקסי מושך את התמונה בצד שרת.
            try {
                return await loadViaImageProxy(url);
            } catch (ep) {
                diag.push('proxy: ' + ((ep && ep.message) || ep));
                console.warn('image proxy failed, falling back to <img crossOrigin>', ep);
            }
            try {
                return await loadCropImgEl(bust, 'anonymous');
            } catch (e2) {
                diag.push('img: ' + ((e2 && e2.message) || e2));
            }
            // שתי הדרכים נכשלו - מריצים סוללת אבחון קצרה שמגלה איפה בדיוק נשברת הטעינה
            diag.push(await diagnoseImageAccess(bust));
            const err = new Error(diag.join(' | '));
            err.userNote = diag.join('\n');
            throw err;
        }

        // סוללת אבחון לכישלון טעינת תמונה: (1) האם ה-host של התמונה נגיש בכלל (fetch חופשי
        // בלי CORS - אם זה מצליח, השרת נגיש והבעיה היא רק בבדיקת ה-CORS; אם נכשל, יש חסימה
        // ברמת המכשיר/רשת), (2) בקרה: host חיצוני אחר של גוגל, (3) בקרה: fetch פנימי לאתר
        // עצמו. התוצאות מוצגות בהודעת השגיאה כדי שצילום מסך יגלה את הגורם בסבב אחד.
        async function diagnoseImageAccess(bustedUrl) {
            const probe = async (u, opts) => {
                try {
                    const ctl = new AbortController();
                    const t = setTimeout(() => ctl.abort(), 8000);
                    const r = await fetch(u, Object.assign({ signal: ctl.signal }, opts));
                    clearTimeout(t);
                    return 'ok:' + r.type + ':' + r.status;
                } catch (e) { return 'FAIL:' + ((e && (e.name + ' ' + e.message)) || e); }
            };
            let host = '?';
            try { host = new URL(bustedUrl).host; } catch (e) {}
            const a = await probe(bustedUrl, { mode: 'no-cors', cache: 'no-store' });
            const b = await probe('https://www.gstatic.com/generate_204?cb=' + Date.now(), { mode: 'no-cors', cache: 'no-store' });
            const c = await probe('./icon-192.png', { cache: 'no-store' });
            return 'host=' + host + '\nfree=' + a + '\ngstatic=' + b + '\nlocal=' + c;
        }

        function loadCropImgEl(src, cors) {
            return new Promise((resolve, reject) => {
                const img = new Image();
                if (cors) img.crossOrigin = cors;
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error('image element load failed'));
                img.src = src;
            });
        }

        window.openManualCrop = function() {
            // מסך עריכה של מסמך קיים: החיתוך חל על התמונה השמורה ב-Storage.
            // crossOrigin נדרש כדי שאפשר יהיה לצייר את התמונה על קנבס ולקרוא פיקסלים.
            if (editCropInvoice && editCropInvoice.imageUrl) {
                loadSavedImageForCrop(editCropInvoice.imageUrl)
                    .then((img) => {
                        cropState = { img, mode: 'edit', pageIdx: -1, quad: null, dragIdx: null, scale: 1 };
                        document.getElementById('cropModalOverlay').classList.remove('hidden');
                        bindCropCanvasEvents();
                        layoutCropCanvas();
                    })
                    .catch((err) => {
                        console.warn('saved crop image load failed', err);
                        alert('לא הצלחתי לטעון את התמונה השמורה לחיתוך. בדוק חיבור ונסה שוב.' + ((err && err.userNote) ? '\n(' + err.userNote + ')' : ''));
                    });
                return;
            }
            if (!recognizedImageBase64) return;
            // עמוד בודד נבחר: החיתוך חל על העמוד עצמו (שריד גם אם משנים סימון עמודים אחר כך).
            // כמה עמודים: החיתוך חל על תמונת התצוגה המאוחדת (זו התמונה שנשמרת).
            const selIdx = currentScanPages.map((_, i) => i).filter(i => selectedScanPages[i] !== false);
            const single = selIdx.length === 1;
            const srcUrl = single ? `data:image/jpeg;base64,${currentScanPages[selIdx[0]]}` : recognizedImageBase64;
            const img = new Image();
            img.onload = () => {
                cropState = { img, mode: single ? 'page' : 'preview', pageIdx: single ? selIdx[0] : -1, quad: null, dragIdx: null, scale: 1 };
                document.getElementById('cropModalOverlay').classList.remove('hidden');
                bindCropCanvasEvents();
                layoutCropCanvas();
            };
            img.onerror = () => alert('לא הצלחתי לטעון את התמונה לחיתוך.');
            img.src = srcUrl;
        };

        window.closeManualCrop = function() {
            document.getElementById('cropModalOverlay').classList.add('hidden');
            cropState = null;
        };

        window.resetManualCrop = function() {
            const st = cropState; if (!st) return;
            const canvas = document.getElementById('cropModalCanvas');
            st.quad = defaultCropQuad(canvas.width, canvas.height);
            drawCropCanvas();
        };

        window.confirmManualCrop = async function() {
            const st = cropState; if (!st) return;
            try {
                // חזרה לקואורדינטות המקור + מרווח קטן החוצה (3%) כדי לא לגזור קצה של המסמך
                const inv = 1 / st.scale;
                let P = st.quad.map(p => [p[0] * inv, p[1] * inv]);
                const cx = P.reduce((a, p) => a + p[0], 0) / 4, cy = P.reduce((a, p) => a + p[1], 0) / 4;
                P = P.map(p => [cx + (p[0] - cx) * 1.03, cy + (p[1] - cy) * 1.03]);
                const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
                let outW = Math.round(Math.max(dist(P[0], P[1]), dist(P[3], P[2])));
                let outH = Math.round(Math.max(dist(P[0], P[3]), dist(P[1], P[2])));
                if (outW < 60 || outH < 60) { alert('הסימון קטן מדי - סמן את פינות המסמך.'); return; }
                const srcC = document.createElement('canvas');
                srcC.width = st.img.width; srcC.height = st.img.height;
                const sctx = srcC.getContext('2d', { willReadFrequently: true });
                sctx.drawImage(st.img, 0, 0);
                const capR = Math.min(1, 2000 / Math.max(outW, outH));
                outW = Math.round(outW * capR); outH = Math.round(outH * capR);
                let out = warpQuad(sctx.getImageData(0, 0, srcC.width, srcC.height), P, outW, outH);
                if (!out) { alert('החיתוך נכשל - נסה לסמן שוב.'); return; }
                out = enhanceDocument(out);
                const [fw, fh] = capDocumentSize(out.width, out.height);
                if (fw !== out.width || fh !== out.height) {
                    const fin = document.createElement('canvas'); fin.width = fw; fin.height = fh;
                    const fctx = fin.getContext('2d'); fctx.imageSmoothingQuality = 'high';
                    fctx.drawImage(out, 0, 0, fw, fh);
                    out = fin;
                }
                const dataUrl = out.toDataURL('image/jpeg', UPLOAD_JPEG_QUALITY);
                if (st.mode === 'page') {
                    currentScanPages[st.pageIdx] = dataUrl.split(',')[1];
                    currentScanThumbs[st.pageIdx] = await makeThumb(currentScanPages[st.pageIdx]);
                    closeManualCrop();
                    scanPreviewPromise = rebuildScanPreview();
                    renderPageSelector();
                } else if (st.mode === 'edit') {
                    // מסמך קיים: מעלים את התמונה החתוכה לאותו נתיב ב-Storage ומעדכנים את imageUrl במסמך
                    const okBtn = document.querySelector('#cropModalOverlay .crop-ok');
                    if (okBtn) { okBtn.disabled = true; okBtn.innerText = 'מעלה...'; }
                    try {
                        const id = editingInvoiceId;
                        if (!id) throw new Error('no invoice in edit');
                        const fileName = (editingOriginalKind === 'delivery' ? 'dn_' + id : id) + '.jpg';
                        const imgRef = storageRef(storage, `${RESTAURANT_ID}/invoices/${fileName}`);
                        await withTimeout(uploadString(imgRef, dataUrl, 'data_url', { cacheControl: 'no-cache' }), 30000, "העלאת תמונה");
                        const imageUrl = await withTimeout(getDownloadURL(imgRef), 15000, "קבלת קישור לתמונה");
                        await ackOrQueue(setDoc(doc(getInvoicesCollection(), id), { imageUrl, printLayout: null, updatedAt: Date.now() }, { merge: true }), 20000, "עדכון התמונה");
                        if (editCropInvoice) editCropInvoice.imageUrl = imageUrl;
                        // אם סוג המסמך הומר מתישהו, ייתכן שהתמונה הישנה ישבה בנתיב של הסוג הקודם - מנקים אותה
                        try { await deleteObject(storageRef(storage, `${RESTAURANT_ID}/invoices/${(editingOriginalKind === 'delivery' ? id : 'dn_' + id)}.jpg`)); } catch (e) { /* לא קריטי */ }
                        closeManualCrop();
                        renderEditImageWrap(editCropInvoice, true);
                        showToast('התמונה נחתכה ועודכנה ✓', 'ok');
                        loadInvoicesForMonth();   // רענון הטבלאות ברקע כדי שיצביעו לקישור החדש
                    } catch (upErr) {
                        console.warn('edit crop upload failed', upErr);
                        alert('החיתוך הצליח אבל שמירת התמונה נכשלה - בדוק חיבור ונסה שוב.');
                    } finally {
                        if (okBtn) { okBtn.disabled = false; okBtn.innerText = '✓ חתוך'; }
                    }
                } else {
                    recognizedImageBase64 = dataUrl;
                    closeManualCrop();
                    renderScanPreviewWrap();
                }
            } catch (e) {
                console.warn('manual crop failed', e);
                alert('החיתוך נכשל - נסה שוב.');
            }
        };

        // מצייר מחדש את תצוגת התמונה במסך העריכה של מסמך קיים, כולל כפתור החיתוך הידני.
        // bustCache: אחרי החלפת תמונה ב-Storage באותה כתובת - מונע מהדפדפן להציג את הגרסה השמורה בזיכרון.
        function renderEditImageWrap(inv, bustCache = false) {
            const imgWrap = document.getElementById('invoicePreviewImgWrap');
            if (!imgWrap || !inv) return;
            const url = inv.imageUrl ? (bustCache ? inv.imageUrl + '&cb=' + Date.now() : inv.imageUrl) : '';
            imgWrap.innerHTML = inv.imageUrl
                ? (((inv.pageCount || 1) > 1
                    ? `<div style="max-height:280px; overflow-y:auto; border:1px solid #ddd; border-radius:8px;"><a href="#" onclick="openImageViewer('${esc(inv.imageUrl)}'); return false;"><img src="${esc(url)}" style="width:100%; display:block;"></a></div><div style="font-size:0.75em; color:#555; margin-top:2px;">${esc(inv.pageCount)} עמודים - גלול לצפייה</div>`
                    : `<a href="#" onclick="openImageViewer('${esc(inv.imageUrl)}'); return false;"><img src="${esc(url)}" style="max-width:100%; max-height:220px; border-radius:8px; border:1px solid #ddd;"></a>`)
                    + `<div style="margin-top:4px;"><button type="button" class="view-img-btn" onclick="openManualCrop()">✂️ חתוך ידנית (סימון פינות)</button></div>`)
                : '';
        }

        function openInvoiceConfirmForm(recognized, existingInvoice = null, itemsMismatch = false) {
            // מזהה יציב לכל מסמך בנפרד (גם בפיצול) - ניסיון שמירה חוזר דורס את אותו מסמך ולא יוצר כפילות
            pendingNewDocId = pendingInboxItem
                ? (splitScanState ? pendingInboxItem.id + '__' + splitDocKey(splitScanState.groups[splitScanState.idx], splitScanState.results) : pendingInboxItem.id)
                : null;
            correctionRawSnapshot = recognized ? JSON.parse(JSON.stringify(recognized)) : null;
            confirmedIssuerCandidates=scanMode==='income'?[]:supplierCandidateIds(recognized);
            const confirmForm = document.getElementById('invoiceConfirmForm');
            if(!splitScanState)document.getElementById('splitReviewNav')?.setAttribute('hidden','');
            const imgWrap = document.getElementById('invoicePreviewImgWrap');
            const formTitle = document.getElementById('confirmFormTitle');
            const saveBtn = document.getElementById('saveInvoiceBtn');
            const itemsDisplay = document.getElementById('invoiceItemsDisplay');
            const duplicateBox = document.getElementById('duplicateWarningBox');
            const mismatchBox = document.getElementById('mismatchWarningBox');
            if (mismatchBox) {
                mismatchBox.classList.toggle('hidden', !itemsMismatch);
                const det = itemsMismatch ? itemsMismatchDetail(recognized || existingInvoice) : '';
                mismatchBox.innerHTML = '⚠️ בדוק את הסכום מול החשבונית.' + (det ? '<details style="font-weight:normal;font-size:0.9em;margin-top:4px"><summary>פרטים נוספים</summary>' + esc(det) + '</details>' : '');
            }

            const isDeliveryMode = (scanMode === 'delivery');
            const typeGroupEl = document.getElementById('docTypeGroup');
            if (typeGroupEl) typeGroupEl.classList.remove('hidden');   // גם בעריכת מסמך קיים - אפשר להמיר בין חשבונית לתעודה
            const typeHintEl = document.getElementById('docTypeHint');
            if (typeHintEl) {
                typeHintEl.innerText = (!existingInvoice && autoDetectedDocType)
                    ? (autoDetectedDocType.conflict ? '⚠️ שתי קריאות נתנו סוג שונה - בדוק לפי הכותרת במסמך (חשבונית / תעודת משלוח).'
                        : (autoDetectedDocType.sure ? 'זוהה אוטומטית. אפשר לשנות.' : 'לא בטוח בזיהוי - בדוק שהסוג נכון.'))
                    : (existingInvoice ? 'אפשר להמיר בין חשבונית, תעודת משלוח והכנסה - בשמירה המסמך יעבור לרשימה המתאימה.' : '');
                let typeDetails=document.getElementById('docTypeDetails');
                if(!typeDetails){typeDetails=document.createElement('details');typeDetails.id='docTypeDetails';typeDetails.style.cssText='font-size:0.8em;color:#666';typeHintEl.insertAdjacentElement('afterend',typeDetails);}
                typeDetails.hidden=Boolean(existingInvoice||!currentScanMeta?.docTypeNote);
                typeDetails.open=false;
                typeDetails.innerHTML='<summary>פרטים נוספים</summary><div>'+esc(currentScanMeta?.docTypeNote||'')+'</div>';
                typeHintEl.style.color = (!existingInvoice && autoDetectedDocType && (autoDetectedDocType.conflict || !autoDetectedDocType.sure)) ? '#b9770e' : '#16a085';
            }
            applyDocTypeUI();

            renderSupplierSelect();
            const supplierSel = document.getElementById('invoiceSupplierSelect');
            initialSupplierSelection = '';
            const numberInput = document.getElementById('invoiceNumberInput');
            const dateInput = document.getElementById('invoiceDateInput');
            const amountInput = document.getElementById('invoiceAmountInput');
            const paymentInput = document.getElementById('invoicePaymentMethodInput');
            const notesInput = document.getElementById('invoiceNotesInput');
            const printInput = document.getElementById('invoicePrintStatus');
            if (printInput) printInput.value = existingInvoice
                ? (existingInvoice.printStatus || (needsInvoicePrint(existingInvoice) ? 'needed' : 'not_needed'))
                : (pendingInboxItem ? 'needed' : 'not_needed');

            duplicateBox.classList.add('hidden');

            if (existingInvoice) {
                editingInvoiceId = existingInvoice.id;
                editCropInvoice = existingInvoice;
                editingOriginalKind = isDeliveryMode ? 'delivery' : (scanMode === 'income' ? 'income' : 'invoice');
                const editKindName = isDeliveryMode ? 'תעודת משלוח' : (scanMode === 'income' ? 'חשבונית הכנסה' : 'חשבונית');
                if (formTitle) formTitle.innerText = "עריכת " + editKindName + " קיימת";
                if (saveBtn) saveBtn.innerText = "עדכן " + editKindName;
                renderEditImageWrap(existingInvoice);

                const hintElEdit = document.getElementById('supplierMatchHint');
                if (hintElEdit) hintElEdit.innerText = '';
                lastRecognizedSupplierRaw = ''; lastRecognizedTaxId = '';
                const existingParty = scanMode === 'income' ? incomeCustomerName(existingInvoice) : existingInvoice.supplier;
                const roleList = scanMode === 'income' ? customersList : suppliersList;
                if (roleList.includes(existingParty)) {
                    supplierSel.value = existingParty;
                } else if (existingParty && existingParty !== '-') {
                    // שם שמקורו מחוץ לרשימת הספקים (למשל לקוח של חשבונית הכנסה) - מציגים אותו כדי שלא יאבד בעריכה
                    const opt = document.createElement('option');
                    opt.value = existingParty;
                    opt.textContent = existingParty;
                    supplierSel.appendChild(opt);
                    supplierSel.value = existingParty;
                } else {
                    supplierSel.value = '__other__';
                }
                numberInput.value = existingInvoice.invoiceNumber || '';
                if (dateInput) dateInput.value = existingInvoice.invoiceDate || '';
                const existingAmountNum = Number(existingInvoice.amount);
                const existingIsCredit = Number.isFinite(existingAmountNum) && existingAmountNum < 0;
                setCreditMode(existingIsCredit || (isDeliveryMode && isDeliveryReturn(existingInvoice)));
                amountInput.value = existingIsCredit ? String(Math.abs(existingAmountNum)) : (existingInvoice.amount ?? '');
                paymentInput.value = existingInvoice.paymentMethod ?? '';
                notesInput.value = (existingInvoice.notes === 'חשבונית זיכוי') ? '' : (existingInvoice.notes ?? '');
                recognizedItemsList = existingInvoice.items || [];
                recognizedChargesList = Array.isArray(existingInvoice.charges) ? existingInvoice.charges : [];
                recognizedTaxIds = Array.isArray(existingInvoice.taxIds) ? existingInvoice.taxIds : [];
                recognizedSubtotalBeforeVat = existingInvoice.subtotalBeforeVat ?? null;
                recognizedVatAmount = existingInvoice.vatAmount ?? null;
                handwrittenNotesList = normalizeHandwrittenNotes(existingInvoice.handwrittenNotes);
            } else {
                editingInvoiceId = null;
                editCropInvoice = null;
                const newKindName = isDeliveryMode ? 'תעודת משלוח' : (scanMode === 'income' ? 'חשבונית הכנסה' : 'חשבונית');
                if (formTitle) formTitle.innerText = "אישור ואימות " + newKindName;
                if (saveBtn) saveBtn.innerText = "שמור " + newKindName;

                renderScanPreviewWrap();

                lastRecognizedSupplierRaw = (recognized && recognized.supplier) ? String(recognized.supplier) : '';
                lastRecognizedTaxId = (recognized && (recognized.taxId || recognized.businessId)) ? String(recognized.taxId || recognized.businessId) : '';
                if (scanMode === 'income') {
                    // supplier/taxIds from OCR describe the issuer. Only an explicit customer field may select a recipient.
                    const explicitCustomer = String(recognized && recognized.customer || '').trim();
                    supplierSel.value = customersList.includes(explicitCustomer) ? explicitCustomer : '';
                    const hint = document.getElementById('supplierMatchHint');
                    if (hint) { hint.style.color = '#b9770e'; hint.innerText = 'בחר לקוח. שם המנפיק ומזהיו אינם משמשים לזיהוי לקוח.'; }
                } else {
                // מזהים מרובים: זיהוי לפי מפת הכינויים פר-מזהה; קונפליקט = בחירה ידנית בלבד, בלי מיזוג
                const idMatch = matchSupplierByIds(recognized && recognized.taxIds);
                const matchedSupplier = matchSupplier(lastRecognizedSupplierRaw, lastRecognizedTaxId) || idMatch.supplier;
                const hintEl = document.getElementById('supplierMatchHint');
                if (idMatch.conflict) {
                    supplierSel.value = '';
                    if (hintEl) { hintEl.style.color = '#c0392b'; hintEl.innerText = '⚠️ מזהים שונים בחשבונית מקושרים לספקים שונים (' + idMatch.hits.join(', ') + ') - בדוק ובחר ידנית. לא אוחד דבר.'; }
                } else if (recognized && recognized.idAmbiguous && hintEl) {
                    if (matchedSupplier) { supplierSel.value = matchedSupplier; recognized.supplier = matchedSupplier; }
                    else supplierSel.value = '';
                    hintEl.style.color = '#b9770e';
                    hintEl.innerText = 'מודפסים כמה מזהי מנפיק - לא נבחר מזהה אוטומטית. ' + (matchedSupplier ? `הספק זוהה לפי שם/מזהה מוכר: ${matchedSupplier}.` : 'בחר ספק ידנית.');
                } else if (matchedSupplier) {
                    supplierSel.value = matchedSupplier;
                    recognized.supplier = matchedSupplier;
                    if (hintEl) { hintEl.style.color = '#16a085'; hintEl.innerText = '✓ הספק זוהה אוטומטית'; }
                } else {
                    supplierSel.value = '';
                    if (hintEl) {
                        hintEl.style.color = '#c0392b';
                        hintEl.innerText = lastRecognizedSupplierRaw
                            ? `לא זוהה ספק ברשימה (נקרא: "${lastRecognizedSupplierRaw}"). בחר ספק - המערכת תזכור לפעם הבאה.`
                            : 'לא זוהה ספק. בחר ספק ידנית.';
                    }
                }
                }
                notesInput.value = '';

                numberInput.value = (recognized && recognized.invoiceNumber) ? recognized.invoiceNumber : '';
                // תאריך שזוהה ע"י ה-AI (YYYY-MM-DD) - מקבלים רק תאריך תקין, אחרת משאירים ריק
                if (dateInput) {
                    const d = recognized && recognized.invoiceDate;
                    dateInput.value = (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d).getTime())) ? d : '';
                }
                const recognizedAmountNum = (recognized && typeof recognized.amount === 'number') ? recognized.amount : null;
                setCreditMode(recognizedAmountNum !== null && recognizedAmountNum < 0);
                amountInput.value = recognizedAmountNum === null ? '' : String(recognizedAmountNum < 0 ? Math.abs(recognizedAmountNum) : recognizedAmountNum);
                paymentInput.value = (recognized && recognized.paymentMethod) ? recognized.paymentMethod : '';
                recognizedItemsList = (recognized && Array.isArray(recognized.items)) ? recognized.items : [];
                recognizedChargesList = (recognized && Array.isArray(recognized.charges)) ? recognized.charges : [];
                recognizedTaxIds = (recognized && Array.isArray(recognized.taxIds)) ? recognized.taxIds : [];
                recognizedSubtotalBeforeVat = (recognized && recognized.subtotalBeforeVat != null) ? recognized.subtotalBeforeVat : null;
                recognizedVatAmount = (recognized && recognized.vatAmount != null) ? recognized.vatAmount : null;
                handwrittenNotesList = normalizeHandwrittenNotes(recognized && recognized.handwrittenNotes);

                if (recognized) {
                    const dupList = isDeliveryMode ? monthlyNotes : (scanMode === 'income' ? monthlyIncome : monthlyInvoices);
                    const isDuplicate = dupList.some(inv => isSameDocument(inv, recognized, isDeliveryMode, (!isDeliveryMode && scanMode === 'income')));

                    if (isDuplicate) {
                        duplicateBox.classList.remove('hidden');
                        alert(`⚠️ אזהרה: נראית ${isDeliveryMode ? 'תעודה' : 'חשבונית'} זו כבר קיימת במאגר!\n(ספק: ${recognized.supplier}, סכום: ${recognized.amount} ₪${recognized.invoiceNumber ? ', מס\' חשבונית: ' + recognized.invoiceNumber : ''})`);
                    }
                }
            }

            const chargesToShow = (recognized && Array.isArray(recognized.charges) ? recognized.charges : null)
                || (existingInvoice && Array.isArray(existingInvoice.charges) ? existingInvoice.charges : []);
            if (recognizedItemsList.length > 0) {
                itemsDisplay.innerHTML = itemsEditHtml() + chargesHtml(chargesToShow);
            } else {
                itemsDisplay.innerHTML = 'לא זוהו פרטים בשרת.' + chargesHtml(chargesToShow);
            }

            renderHandwrittenBox();
            refreshDateHint();
            refreshNumberHint();
            renderPageSelector();
            const addRow = document.getElementById('addPagesRow');
            if (addRow) addRow.classList.toggle('hidden', Boolean(existingInvoice) || currentScanPages.length === 0);
            let taxLearnLabel = document.getElementById('supplierTaxLearningLabel');
            if(!taxLearnLabel) {
                taxLearnLabel=document.createElement('label');taxLearnLabel.id='supplierTaxLearningLabel';
                taxLearnLabel.style.cssText='font-size:0.85em;color:#765a18;display:block;margin:5px 0;line-height:1.5;';
                supplierSel.insertAdjacentElement('afterend',taxLearnLabel);
            }
            let manageLearning=document.getElementById('manageRecognitionLearning');
            if(!manageLearning){manageLearning=document.createElement('button');manageLearning.id='manageRecognitionLearning';manageLearning.type='button';manageLearning.textContent='ניהול תיקונים לזיהוי';manageLearning.style.cssText='font-size:0.8em;width:auto;margin:4px 0;';manageLearning.onclick=window.manageRecognitionExamples;taxLearnLabel.insertAdjacentElement('afterend',manageLearning);}
            taxLearnLabel.replaceChildren();
            let learningDetails=document.getElementById('supplierLearningDetails');
            if(!learningDetails){learningDetails=document.createElement('details');learningDetails.id='supplierLearningDetails';learningDetails.style.cssText='font-size:0.85em;margin:6px 0;color:#666';learningDetails.innerHTML='<summary>לזכור לפעם הבאה (לא חובה)</summary>';supplierSel.insertAdjacentElement('afterend',learningDetails);}
            learningDetails.append(taxLearnLabel,manageLearning);
            const taxLearningAllowed=!existingInvoice && scanMode!=='income' && confirmedIssuerCandidates.length>0;
            learningDetails.hidden=false; // ניהול תיקונים נשאר נגיש גם כשאין מזהה לשמירה
            learningDetails.open=false;
            taxLearnLabel.style.display=taxLearningAllowed?'block':'none';
            if(taxLearningAllowed) {
                const cb=document.createElement('input');cb.type='checkbox';cb.id='confirmSupplierTaxLearning';cb.style.cssText='width:16px;vertical-align:middle;margin-left:5px;';
                taxLearnLabel.append(cb,document.createTextNode('בדקתי מול המקור: המזהים '+confirmedIssuerCandidates.join(', ')+' שייכים לספק שבחרתי. לזכור לפעם הבאה (לא חובה לשמירה).'));
            }
            initialSupplierSelection = supplierSel.value;
            initialDateSelection = dateInput.value;
            initialTypeSelection = document.getElementById('docTypeSelect')?.value;
            let combinedNotice = document.getElementById('combinedScanNotice');
            if (!combinedNotice) {
                combinedNotice = document.createElement('div'); combinedNotice.id = 'combinedScanNotice';
                combinedNotice.style.cssText = 'background:#fff3cd;color:#795b00;padding:10px;border-radius:8px;margin:8px 0;line-height:1.5;font-size:0.9em;';
                formTitle.insertAdjacentElement('afterend', combinedNotice);
            }
            updateScanVerificationNotice();
            combinedNotice.classList.toggle('hidden', Boolean(existingInvoice) || currentScanPages.length === 0);
            const hwStatus = document.getElementById('handwritingStatus');
            if (hwStatus) {
                const m = currentScanMeta;
                if (existingInvoice || !m) hwStatus.innerHTML = '';
                else if (currentScanPages.length && !m.handwritingReported) hwStatus.innerHTML = '<span style="color:#b9770e;">⚠️ בדיקת כתב יד לא דווחה במלואה - יש לבדוק מול המקור.</span>';
                else if (!m.handwritingField) hwStatus.innerHTML = '<span style="color:#b9770e;">⚠️ השרת לא החזיר שדה כתב יד - יש לפרוס מחדש את הפונקציה recognizeInvoice המעודכנת.</span>';
                else if (!handwrittenNotesList.length) hwStatus.innerHTML = '<span style="color:#999;">לא זוהה כתב יד במסמך.</span>';
                else hwStatus.innerHTML = '';
            }
            renderScanSupplierAction(Boolean(existingInvoice));
            refreshPriceAlerts(!existingInvoice);
            confirmForm.classList.remove('hidden');
            confirmForm.scrollIntoView({ behavior: 'smooth' });
        }

        function renderScanSupplierAction(existing) {
            let addSupplierBtn=document.getElementById('scanAddSupplierBtn');
            if(!addSupplierBtn){addSupplierBtn=document.createElement('button');addSupplierBtn.id='scanAddSupplierBtn';addSupplierBtn.type='button';addSupplierBtn.textContent='בחר / הוסף ספק חדש';addSupplierBtn.style.cssText='margin:6px 0;font-size:0.85em;background:#647887';document.getElementById('supplierMatchHint').insertAdjacentElement('afterend',addSupplierBtn);}
            addSupplierBtn.hidden=existing||scanMode==='income'||!lastRecognizedSupplierRaw.trim()||Boolean(document.getElementById('invoiceSupplierSelect').value && document.getElementById('invoiceSupplierSelect').value!=='__other__');
            addSupplierBtn.onclick=async()=>{if(recognitionBusy())return;addSupplierBtn.disabled=true;try{await offerAddNewSupplier(lastRecognizedSupplierRaw);if(document.getElementById('invoiceSupplierSelect').value)addSupplierBtn.hidden=true;}finally{addSupplierBtn.disabled=false;}};
        }

        window.editInvoiceEntry = function(invoiceId) {
            const inv = monthlyInvoices.find(i => i.id === invoiceId) || monthlyIncome.find(i => i.id === invoiceId);
            if (!inv) return;
            scanMode = (inv.docType === 'income') ? 'income' : 'invoice';
            recognizedImageBase64 = null;
            currentScanMeta = null;
            openInvoiceConfirmForm(null, inv, itemsMismatchTotal(inv));
        };


        // ---- הדפסה: פותח את חלון ההדפסה של אנדרואיד (HP Print Service וכו') עם עמודי המסמך שנסרק ----
        function printPagesBase64(pages) {
            return new Promise((resolve) => {
                if (!pages || !pages.length) { resolve(false); return; }
                let area = document.getElementById('printArea');
                if (area) area.remove();
                area = document.createElement('div');
                area.id = 'printArea';
                const imgs = pages.map(b64 => {
                    const wrap = document.createElement('div');
                    wrap.className = 'print-page';
                    const img = new Image();
                    img.src = 'data:image/jpeg;base64,' + b64;
                    wrap.appendChild(img);
                    area.appendChild(wrap);
                    return img;
                });
                document.body.appendChild(area);
                const cleanup = () => { const a = document.getElementById('printArea'); if (a) a.remove(); window.removeEventListener('afterprint', cleanup); };
                window.addEventListener('afterprint', cleanup);
                Promise.all(imgs.map(i => i.decode ? i.decode().catch(() => {}) : Promise.resolve())).then(() => {
                    try { window.print(); resolve(true); } catch (e) { cleanup(); alert("לא ניתן לפתוח את חלון ההדפסה."); resolve(false); }
                });
            });
        }

        window.printScannedDocument = async function() {
            if (!currentScanPages.length) { alert("אין מסמך סרוק להדפסה."); return; }
            const pages = selectedPagesList();   // רק העמודים המסומנים
            if (!pages.length) { alert("לא נבחר אף עמוד להדפסה."); return; }
            await printPagesBase64(pages);
        };

        window.saveAndPrintInvoice = async function() {
            const pages = selectedPagesList();
            if (!pages.length) { alert("אין עמוד מסומן להדפסה. השתמש ב'שמור חשבונית'."); return; }
            // שמירה מוצלחת מחזירה true; בפיצול הטופס נפתח מחדש למסמך הבא ולכן לא מסתמכים על מצב הטופס
            const saved = await window.saveInvoiceEntry();
            if (saved) await printPagesBase64(pages);
        };

        window.cancelInvoiceEntry = async function() {
            if(recognitionBusy()||splitNavigationBusy)return;
            if(splitScanState){await navigateSplitReview(true);return;}
            finishCancelInvoiceEntry();
        };
        function finishCancelInvoiceEntry() {
            document.getElementById('invoiceConfirmForm').classList.add('hidden'); window.scrollTo(0, 0);
            editCropInvoice = null;
            recognizedImageBase64 = null;
            recognizedItemsList = [];
            recognizedChargesList = []; recognizedTaxIds = []; recognizedSubtotalBeforeVat = null; recognizedVatAmount = null;
            editingInvoiceId = null;
            pendingNewDocId = null;
            scanMode = 'invoice';
            autoDetectedDocType = null;
            currentScanMeta = null;
            handwrittenNotesList = [];
            renderHandwrittenBox();
            reopenInboxIfNeeded();
            renderSplitNavigation();
            releaseRecognitionReview();
        }

        function makeInvoiceId() {
            if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
            return `${Date.now()}_${Math.floor(Math.random()*1000000)}`;
        }

        window.saveInvoiceEntry = async function() {
            if (scanMode === 'delivery') return saveDeliveryNoteEntry();
            const saveBtn = document.getElementById('saveInvoiceBtn');
            const supplierSel = document.getElementById('invoiceSupplierSelect');
            let supplier = supplierSel.value;
            // חשבונית הכנסה: נבחרה במפורש בסוג המסמך, או שכתבו "הכנסה" בשדה אמצעי התשלום -
            // נשמרת ברשימת ההכנסות הנפרדת ולא נכנסת לדוח הספקים החודשי.
            const isIncome = (scanMode === 'income') || document.getElementById('invoicePaymentMethodInput').value.trim() === 'הכנסה';
            if (isIncome && scanMode !== 'income') {
                scanMode = 'income'; applyDocTypeUI(); renderSupplierSelect();
                alert('המסמך סווג כהכנסה. בחר לקוח מרשימת הלקוחות לפני השמירה.'); return;
            }
            if (!supplier) { alert(isIncome ? "אנא בחר לקוח." : "אנא בחר ספק."); return; }
            if (supplier === '__other__') {
                const custom = await appPrompt(isIncome ? "הקלד את שם הלקוח:" : "הקלד את שם הספק:");
                if (!custom || !custom.trim()) { alert(isIncome ? "אנא הכנס שם לקוח." : "אנא הכנס שם ספק."); return; }
                supplier = custom.trim();
                if (isIncome) {
                    try { await persistNewCustomer(supplier); }
                    catch (e) { alert('לא ניתן להוסיף לקוח: ' + e.message); return; }
                }
                if (!isIncome && !suppliersList.includes(supplier)) {
                    suppliersList.push(supplier);
                    try { await ackOrQueue(setDoc(getSettingsDoc("suppliers_list"), { suppliers: suppliersList }), 8000, "רשימת ספקים"); } catch(e){ console.warn("שמירת רשימת ספקים נכשלה:", e); showToast("⚠️ שמירת רשימת הספקים נכשלה - נסה שוב.", "err"); }
                }
            }
            const supplierFeedback = {rawName:lastRecognizedSupplierRaw,rawTax:lastRecognizedTaxId,role:isIncome?'income':'invoice',taxConfirmed:Boolean(document.getElementById('confirmSupplierTaxLearning')?.checked),eligibleIds:confirmedIssuerCandidates.slice(),confirmed:supplier !== initialSupplierSelection || Boolean(document.getElementById('confirmSupplierTaxLearning')?.checked)};
            const learningRawAtSave=document.getElementById('confirmSupplierTaxLearning')?.checked ? correctionRawSnapshot : null;
            const learningTypeChanged=document.getElementById('docTypeSelect')?.value !== initialTypeSelection;
            const learningDateChanged=document.getElementById('invoiceDateInput').value !== initialDateSelection;
            const scanMetaAtSave = currentScanMeta ? {...currentScanMeta,userChanged:document.getElementById('invoiceDateInput').value !== initialDateSelection} : null;

            const invoiceNumber = document.getElementById('invoiceNumberInput').value.trim();
            const amount = readEffectiveInvoiceAmount();
            if (!Number.isFinite(amount) || amount === 0) return warnInvalidInvoiceAmount();
            const paymentMethod = document.getElementById('invoicePaymentMethodInput').value.trim();
            let notes = document.getElementById('invoiceNotesInput').value.trim();
            if (notes === 'חשבונית זיכוי') notes = '';
            const invoiceDate = (document.getElementById('invoiceDateInput').value || '').trim();
            const selectedMonth = getSelectedInvoiceMonth();
            // אם הוזן תאריך - החשבונית משויכת לחודש של התאריך, ולא בהכרח לחודש שנבחר בתצוגה
            const monthKey = invoiceDate ? invoiceDate.slice(0, 7) : selectedMonth;
            const isUpdate = Boolean(editingInvoiceId);

            if (invoiceDate && monthKey !== selectedMonth) {
                const [dy, dm, dd] = invoiceDate.split('-');
                const [my, mm] = monthKey.split('-');
                if (!await appConfirm(`תאריך החשבונית הוא ${dd}/${dm}/${dy}, ולכן היא תישמר בחודש ${mm}/${my} (ולא בחודש שמוצג עכשיו).\nלהמשיך?`)) {
                    return;
                }
            }

            // בדיקת כפילות אמיתית לפני שמירה בפועל - לא רק אזהרה חזותית, אלא חסימה שדורשת אישור מפורש
            if (!isUpdate) {
                // בדיקת הכפילות מתבצעת מול החודש שאליו החשבונית תישמר בפועל
                let compareList = isIncome ? monthlyIncome : monthlyInvoices;
                if (monthKey !== selectedMonth) {
                    try {
                        const snapCmp = await getDocs(query(getInvoicesCollection(), where("monthKey", "==", monthKey)));
                        compareList = snapCmp.docs.map(d => d.data()).filter(x => isIncome ? x.docType === 'income' : (x.docType !== 'delivery_note' && x.docType !== 'income'));
                    } catch (e) { compareList = []; }
                }
                const isDuplicate = compareList.some(inv => isSameDocument(inv, { supplier, invoiceNumber, invoiceDate, amount }, false, isIncome));
                if (isDuplicate && !await appConfirm(`⚠️ חשבונית דומה (${isIncome ? 'לקוח' : 'ספק'}: ${supplier}, סכום: ${amount} ₪) כבר קיימת במערכת.\nלשמור בכל זאת?`)) {
                    return;
                }
            }

            if (saveBtn) { saveBtn.disabled = true; saveBtn.innerText = "שומר..."; }

            try {
                await scanPreviewPromise;   // ממתין שהתמונה תתאים לעמודים שסומנו
                applySplitSaveIdentity(invoiceNumber, supplier, isIncome ? 'income' : (amount < 0 ? 'credit' : 'invoice'));
                const invoiceId = docIdForSave();
                const invData = {
                    id: invoiceId, docType: isIncome ? 'income' : 'invoice', supplier, invoiceNumber, invoiceDate, amount, paymentMethod, notes, monthKey,
                    items: recognizedItemsList, handwrittenNotes: keptHandwrittenNotes()
                };
                if (editingInvoiceId && editingOriginalKind === 'delivery') invData.deliveryReturn = deleteField();
                if (isIncome && editingInvoiceId) {
                    const oldIncome = monthlyIncome.find(r => r.id === editingInvoiceId);
                    if (oldIncome && Object.prototype.hasOwnProperty.call(oldIncome, 'customer')) invData.customer = supplier;
                }
                if (recognizedChargesList.length) invData.charges = recognizedChargesList;
                if (recognizedTaxIds.length) invData.taxIds = recognizedTaxIds;
                if (recognizedSubtotalBeforeVat != null) invData.subtotalBeforeVat = recognizedSubtotalBeforeVat;
                if (recognizedVatAmount != null) invData.vatAmount = recognizedVatAmount;
                // סימון מקור: חשבונית שנשמרה אחרי שנפתחה מתיבת המייל (להדפסה לרואה חשבון)
                if (pendingInboxItem) invData.source = pendingInboxItem.source || 'email';
                const printInput = document.getElementById('invoicePrintStatus');
                if (printInput) invData.printStatus = printInput.value;
                if (!isUpdate) {
                    invData.createdAt = Date.now();
                    if (recognizedImageBase64) invData.pageCount = recognizedPageCount;
                    // התראות עליית מחיר נשמרות על החשבונית עצמה, לצורך כרטיס "שינויי מחיר החודש"
                    if (!isIncome && amount > 0) {
                        try { invData.priceAlerts = (await computePriceChanges(supplier, recognizedItemsList, invoiceDate)).ups; } catch (e) { /* לא קריטי */ }
                    }
                } else {
                    invData.updatedAt = Date.now();
                }

                // שמירת התמונה המקורית ל-Firebase Storage מתבצעת ברקע (לא חוסמת) - כך שהמשתמש
                // לא צריך לחכות להעלאת התמונה כדי לראות שהחשבונית נשמרה. אם ההעלאה נכשלת/איטית,
                // החשבונית עצמה כבר נשמרה בהצלחה והתמונה פשוט לא תצורף אליה.
                if (recognizedImageBase64) {
                    const imgToUpload = recognizedImageBase64;
                    const printLayout = scanPrintLayouts.get(imgToUpload) || null;
                    (async () => {
                        try {
                            const imgRef = storageRef(storage, `${RESTAURANT_ID}/invoices/${invoiceId}.jpg`);
                            await withTimeout(uploadString(imgRef, imgToUpload, 'data_url'), 30000, "העלאת תמונה");
                            const imageUrl = await withTimeout(getDownloadURL(imgRef), 15000, "קבלת קישור לתמונה");
                            await setDoc(doc(getInvoicesCollection(), invoiceId), { imageUrl, printLayout }, { merge: true });
                            if (getSelectedInvoiceMonth() === monthKey) loadInvoicesForMonth();
                        } catch (imgErr) {
                            console.warn("שמירת תמונת החשבונית נכשלה/נמשכה זמן רב מדי, החשבונית נשמרה בלי תמונה:", imgErr);
                        }
                    })();
                }

                if(splitScanState)splitScanState.savedAllSelected=selectedScanPages.every(x=>x!==false);
                const splitSave = (splitScanState && pendingInboxItem)
                    ? { item: pendingInboxItem, group: splitScanState.groups[splitScanState.idx] } : null;
                if (splitSave) {
                    const meta = { number: invoiceNumber, supplier, kind: amount < 0 ? 'חשבונית זיכוי' : (isIncome ? 'חשבונית הכנסה' : 'חשבונית') };
                    const ownersWrite = splitOwnershipWrite(splitSave.item, splitSave.group, invoiceId, meta);
                    const batch = writeBatch(db);
                    batch.set(doc(getInvoicesCollection(), invoiceId), invData, { merge: true });
                    batch.set(doc(inboxCol(), splitSave.item.id), ownersWrite, { merge: true });
                    await ackOrQueue(batch.commit(), 20000, "שמירת החשבונית");
                    splitSave.item.splitOwners = ownersWrite.splitOwners;   // מצב מקומי רק אחרי הצלחה
                    splitSave.item.splitOwnersMeta = ownersWrite.splitOwnersMeta;
                    splitSave.item.splitSkipped = ownersWrite.splitSkipped;
                } else {
                    await ackOrQueue(
                        setDoc(doc(getInvoicesCollection(), invoiceId), invData, { merge: true }),
                        20000,
                        "שמירת החשבונית"
                    );
                }
                rememberStandaloneSplitSave(invoiceId,{number:invoiceNumber,supplier,kind:isIncome?'חשבונית הכנסה':'חשבונית'});
                if (!isIncome && navigator.onLine !== false) await learnSupplierAlias(supplier, supplierFeedback);
                await learnCorrectionExample(learningRawAtSave,{docType:learningTypeChanged?'invoice':'',invoiceDate:learningDateChanged?invoiceDate:''},isIncome?'income':'invoice',invoiceId);
                if (!isIncome && !isUpdate && amount > 0) {
                    try { await updatePriceBook(supplier, recognizedItemsList, invoiceDate, 'invoice'); } catch (e) { console.warn("עדכון מחירון נכשל:", e); }
                }
                const moreSplitDocs = Boolean(splitScanState);
                // בפיצול, פריט ההמתנה נסגר רק כשכל עמוד מקור בקובץ נשמר - לא סתם בסוף הסדרה
                if (!moreSplitDocs) {
                    if (!splitScanState || splitAllPagesAccounted(pendingInboxItem, splitScanState)) {
                        try { markInboxDone(invoiceNumber, amount); } catch (e) {}
                        pendingInboxItem = null;   // גם אם הפריט לא סומן כטופל, הוא לא יסמן חשבונית עתידית בטעות
                    } else {
                        showToast('עמודים ' + splitUnaccountedPages(pendingInboxItem, splitScanState).join(', ') + ' עוד לא נשמרו - הפריט נשאר בתור ההמתנה.', 'err');
                    }
                    splitScanState = null;
                }
                document.getElementById('invoiceConfirmForm').classList.add('hidden'); window.scrollTo(0, 0);
                if (!moreSplitDocs) reopenInboxIfNeeded();
                recognizedImageBase64 = null;
                recognizedItemsList = [];
                recognizedChargesList = []; recognizedTaxIds = []; recognizedSubtotalBeforeVat = null; recognizedVatAmount = null;
                handwrittenNotesList = [];
                editingInvoiceId = null;
                editCropInvoice = null;
                pendingNewDocId = null;
                if (!isIncome && !isUpdate) learnDateChoice(supplier, invoiceDate, scanMetaAtSave);
                const savedKind = isIncome ? 'income' : 'invoice';
                let saveMsg;
                if (!isUpdate) saveMsg = isIncome ? "חשבונית ההכנסה נשמרה בהצלחה!" : "החשבונית נשמרה בהצלחה!";
                else if (editingOriginalKind === 'delivery') saveMsg = "התעודה הומרה לחשבונית בהצלחה!";
                else if (editingOriginalKind === 'income' && savedKind !== 'income') saveMsg = "חשבונית ההכנסה הומרה לחשבונית ספק בהצלחה!";
                else if (editingOriginalKind !== 'income' && savedKind === 'income') saveMsg = "החשבונית הועברה לרשימת ההכנסות בהצלחה!";
                else saveMsg = isIncome ? "חשבונית ההכנסה עודכנה בהצלחה!" : "החשבונית עודכנה בהצלחה!";
                alert(saveMsg + (moreSplitDocs ? '\nממשיכים בבדיקת המסמכים.' : ''));
                scanMode = 'invoice';
                if (monthKey !== selectedMonth) {
                    const monthEl = document.getElementById('invoiceMonthSelect');
                    if (monthEl) monthEl.value = monthKey;
                    customReportEdits = {};
                }
                loadInvoicesForMonth();
                if (moreSplitDocs) { await advanceSplitReview('saved'); }
                return true;
            } catch(e) {
                alert("שגיאה בשמירת החשבונית: " + (e && e.message ? e.message : "שגיאה לא ידועה") + "\nניתן לנסות שוב.");
            } finally {
                if (saveBtn) { saveBtn.disabled = false; saveBtn.innerText = (isUpdate ? "עדכן " : "שמור ") + (isIncome ? "חשבונית הכנסה" : "חשבונית"); }
            }
        };

        const saveInvoiceEntryWithoutNavigationLock=window.saveInvoiceEntry;
        window.saveInvoiceEntry=async function(){
            if(recognitionBusy()||splitNavigationBusy)return false;
            splitNavigationBusy=true;splitNavBusy(true);
            try{return await saveInvoiceEntryWithoutNavigationLock();}
            finally{splitNavigationBusy=false;splitNavBusy(false);if(!recognitionReviewOpen())releaseRecognitionReview();}
        };

        window.deleteInvoiceEntry = async function(invoiceId) {
            if (!await appConfirm("למחוק את החשבונית הזו?")) return;
            try {
                const inv = monthlyInvoices.find(i => i.id === invoiceId);
                await ackOrQueue(deleteDoc(doc(getInvoicesCollection(), invoiceId)), 15000, "מחיקה");
                if (inv && inv.imageUrl) {
                    for (const path of [`${invoiceId}.jpg`, `dn_${invoiceId}.jpg`]) { try { await deleteObject(storageRef(storage, `${RESTAURANT_ID}/invoices/${path}`)); } catch(e) { /* לא קריטי אם התמונה כבר לא קיימת */ } }
                }
                loadInvoicesForMonth();
            } catch(e) { alert("שגיאה במחיקת החשבונית."); }
        };

        function getReportEditsDoc(monthKey) { return getSettingsDoc(`report_edits_${monthKey}`); }

        // שומר את עריכות הדוח הידניות ב-Firestore כדי שלא יאבדו ברענון דף (best-effort, לא חוסם את הממשק)
        async function persistReportEdits(monthKey) {
            const state = reportWriteState(monthKey);
            const id = ++state.latest;
            state.activity++;
            state.pending.add(id);
            const fingerprint = reportEditsFingerprint(customReportEdits);
            try {
                await setDoc(getReportEditsDoc(monthKey), { edits: customReportEdits });
                if (id === state.latest) state.confirmed = fingerprint;
            } catch (e) {
                state.rejected = true;
                console.warn("שמירת עריכות הדוח נכשלה:", e);
            } finally {
                state.pending.delete(id);
                state.activity++;
            }
        }

        // A final file represents the displayed month only after its inputs and this tab's edits are confirmed.
        // The existing setDoc payload, document ID and overwrite behavior are unchanged.
        let monthlyInvoiceServerMonth = '';
        const reportSaveObserved = new Map();
        function reportWriteState(monthKey) {
            if (!reportSaveObserved.has(monthKey)) reportSaveObserved.set(monthKey, { latest: 0, activity: 0, pending: new Set(), confirmed: null, rejected: false });
            return reportSaveObserved.get(monthKey);
        }
        function reportEditsFingerprint(edits) {
            try { return JSON.stringify(edits) ?? null; } catch (e) { return null; }
        }
        function remoteReportSnapshot(snapshot) {
            return snapshot?.metadata?.fromCache === false && snapshot.metadata.hasPendingWrites === false;
        }
        function finalMonthlyReportOutput() {
            const model = monthlyReportOutput();
            if (!model) {
                alert('הדוח לחודש שנבחר עדיין לא נטען. נסה שוב לאחר הטעינה.');
                return null;
            }
            const state = reportWriteState(model.monthKey);
            if (navigator.onLine === false || state.pending.size) {
                alert('הדוח לא יוצא כקובץ סופי: יש להמתין לחיבור ולאישור שהעריכות נשמרו.');
                return null;
            }
            if (state.rejected) {
                alert('לא הופק קובץ סופי: שמירת עריכת הדוח נכשלה. בדוק את העריכות וטען את החודש מחדש לפני ייצוא.');
                return null;
            }
            if (monthlyInvoiceServerMonth !== model.monthKey || state.confirmed === null || state.confirmed !== reportEditsFingerprint(customReportEdits)) {
                alert('לא הופק קובץ סופי: נתוני הדוח לא אומתו מול השרת. טען את החודש מחדש ונסה שוב.');
                return null;
            }
            return model;
        }

        // מציג רק את 10 החשבוניות הראשונות (לפי ספק) כדי לקצר את הגלילה; כפתור "הצג הכול" פותח את השאר
        let invoicesShown = 10, invoicesShownMonth = null;
        window.showAllInvoices = function() { invoicesShown = Infinity; renderInvoicesRows(); };
        function invoicePrintButton(inv) {
            const needed = needsInvoicePrint(inv);
            return `<button class="view-img-btn" data-id="${esc(inv.id)}" onclick="toggleInvoicePrintStatus(this.dataset.id)">${needed ? 'צריך הדפסה' : (inv.printStatus === 'printed' ? 'כבר מודפס' : 'לא סומן להדפסה')} ✎</button>`;
        }
        window.toggleInvoicePrintStatus = async function(id) {
            const inv = monthlyInvoices.find(x => x.id === id) || monthlyIncome.find(x => x.id === id);
            if (!inv) return;
            const next = needsInvoicePrint(inv) ? 'printed' : 'needed';
            if (!await appConfirm(next === 'printed' ? 'לאשר שהחשבונית כבר הודפסה?' : 'לסמן את החשבונית להדפסה?')) return;
            try {
                await setDoc(doc(getInvoicesCollection(), id), { printStatus: next }, { merge: true });
                await loadInvoicesForMonth();
            } catch (e) { alert('הסימון לא נשמר. נסה שוב.'); }
        };
        function renderInvoicesRows() {
            const tbody = document.getElementById('invoicesTableBody');
            if (!tbody) return;
            {
                const list = monthlyInvoices.slice(0, invoicesShown);
                const rowsHtml = list.map(inv => {
                    const amt = Number(inv.amount) || 0;
                    const isCredit = amt < 0;
                    const itemsCount = Array.isArray(inv.items) ? inv.items.length : 0;
                    const itemsTooltip = itemsCount > 0 ? `${itemsCount} פריטים` : '-';
                    
                    return `
                        <tr class="${isCredit ? 'credit-row' : ''}">
                            <td>${esc(inv.supplier)}</td>
                            <td>${esc(inv.invoiceNumber || '-')}${inv.invoiceDate ? `<br><span style="font-size:0.8em; color:#777;">${esc(inv.invoiceDate.split('-').reverse().join('/'))}</span>` : ''}</td>
                            <td class="${isCredit ? 'credit-badge' : ''}">${amt.toFixed(2)} ₪ ${isCredit ? '(זיכוי)' : ''}</td>
                            <td>${esc(payLabel(inv.paymentMethod) || '-')}</td>
                            <td>${esc(itemsTooltip)}${handwrittenBadgeHtml(inv)}</td>
                            <td>${esc(inv.notes || '-')}</td>
                            <td class="act-cell"><div class="act-grid">
                                ${inv.imageUrl ? `<button class="view-img-btn" data-url="${esc(inv.imageUrl)}" onclick="openImageViewer(this.dataset.url)">📷 תמונה</button>` : '<span></span>'}
                                ${invoicePrintButton(inv)}
                                <button class="edit-btn" data-id="${esc(inv.id)}" onclick="editInvoiceEntry(this.dataset.id)">ערוך</button>
                                <button class="delete-btn" data-id="${esc(inv.id)}" onclick="deleteInvoiceEntry(this.dataset.id)">מחק</button>
                            </div></td>
                        </tr>`;
                }).join('');
                const rest = monthlyInvoices.length - list.length;
                const moreRow = rest > 0 ? `<tr><td colspan="7" style="text-align:center;"><button onclick="showAllInvoices()" style="width:auto; margin-top:0; background:#3498db;">הצג הכול (${rest} נוספות)</button></td></tr>` : '';
                tbody.innerHTML = rowsHtml + moreRow;
            }
        }

        // טבלת חשבוניות ההכנסה של החודש - נפרדת מחשבוניות הספקים, כולל סכום חודשי
        // שם הלקוח בחשבונית הכנסה: שדה customer אם קיים; אחרת שדה supplier (בחשבוניות שהוזנו ידנית כותבים שם את הלקוח).
        // אם המסמך הונפק בשם העסק עצמו והלקוח לא נשמר - מציגים "-" ולא ממציאים לקוח.
        const OWN_BUSINESS_TAX_ID = '516068236';
        const OWN_BUSINESS_NAME_RE = /יוקו|י\.\s*ו\.\s*ק\.\s*ו|יזמות/;
        function incomeCustomerName(inv) {
            const c = String(inv.customer || '').trim();
            if (c) return c;
            const tax = String(inv.taxId || '').replace(/\D/g, '');
            if (tax === OWN_BUSINESS_TAX_ID) return '-';
            const s = String(inv.supplier || '').trim();
            if (!s || OWN_BUSINESS_NAME_RE.test(s)) return '-';
            return s;
        }

        // אזור חשבוניות ההכנסה בתוך כרטיס דוח הספקים החודשי (מעקב על המסך) - סיכום נפרד, לא נספר בספקים
        function renderReportIncomeBlock() {
            const tbody = document.getElementById('reportIncomeTableBody');
            const totalCell = document.getElementById('reportIncomeTotalCell');
            if (!tbody || !totalCell) return;
            if (!monthlyIncome.length) {
                tbody.innerHTML = '<tr><td colspan="4" style="color:#888;">אין חשבוניות הכנסה החודש.</td></tr>';
                totalCell.innerText = '0.00 ₪';
                return;
            }
            tbody.innerHTML = monthlyIncome.map(inv => `
                <tr>
                    <td>${esc(incomeCustomerName(inv))}</td>
                    <td>${esc(inv.invoiceNumber || '-')}</td>
                    <td>${inv.invoiceDate ? esc(inv.invoiceDate.split('-').reverse().join('/')) : '-'}</td>
                    <td>${(Number(inv.amount) || 0).toFixed(2)} ₪</td>
                </tr>`).join('');
            totalCell.innerText = monthlyIncome.reduce((s, i) => s + (Number(i.amount) || 0), 0).toFixed(2) + ' ₪';
        }

        function renderIncomeRows() {
            const tbody = document.getElementById('incomeTableBody');
            if (!tbody) return;
            if (monthlyIncome.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="color:#888;">אין חשבוניות הכנסה לחודש זה.</td></tr>';
            } else {
                tbody.innerHTML = monthlyIncome.map(inv => {
                    const amt = Number(inv.amount) || 0;
                    return `
                        <tr>
                            <td>${esc(incomeCustomerName(inv))}</td>
                            <td>${esc(inv.invoiceNumber || '-')}${inv.invoiceDate ? `<br><span style="font-size:0.8em; color:#777;">${esc(inv.invoiceDate.split('-').reverse().join('/'))}</span>` : ''}</td>
                            <td>${amt.toFixed(2)} ₪</td>
                            <td>${esc(payLabel(inv.paymentMethod) || '-')}</td>
                            <td>${esc(inv.notes || '-')}</td>
                            <td class="act-cell"><div class="act-grid">
                                ${inv.imageUrl ? `<button class="view-img-btn" data-url="${esc(inv.imageUrl)}" onclick="openImageViewer(this.dataset.url)">📷 תמונה</button>` : '<span></span>'}
                                ${invoicePrintButton(inv)}
                                <button class="edit-btn" data-id="${esc(inv.id)}" onclick="editInvoiceEntry(this.dataset.id)">ערוך</button>
                                <button class="delete-btn" data-id="${esc(inv.id)}" onclick="deleteInvoiceEntry(this.dataset.id)">מחק</button>
                            </div></td>
                        </tr>`;
                }).join('');
            }
            const totalEl = document.getElementById('incomeTotalCell');
            if (totalEl) totalEl.innerText = monthlyIncome.reduce((s, i) => s + (Number(i.amount) || 0), 0).toFixed(2) + ' ₪';
            renderReportIncomeBlock();
        }

        window.loadInvoicesForMonth = async function() {
            const monthKey = getSelectedInvoiceMonth();
            const outputEpoch = ++monthlyOutputEpoch;
            monthlyOutputReady = '';
            monthlyInvoiceServerMonth = '';
            const outputWriteState = reportWriteState(monthKey);
            const outputLoadActivity = outputWriteState.activity;
            outputWriteState.confirmed = null;
            queueMonthlyReportOutput();
            if (invoicesShownMonth !== monthKey) { invoicesShown = 10; invoicesShownMonth = monthKey; }
            const tbody = document.getElementById('invoicesTableBody');
            tbody.innerHTML = '<tr><td colspan="7" style="color:#888;">טוען נתונים...</td></tr>';

            try {
                const q = query(getInvoicesCollection(), where("monthKey", "==", monthKey));
                const snap = await getDocs(q);
                if (outputEpoch !== monthlyOutputEpoch) return;
                if (remoteReportSnapshot(snap)) monthlyInvoiceServerMonth = monthKey;
                monthlyInvoices = [];
                monthlyNotes = [];
                monthlyIncome = [];
                snap.forEach(d => {
                    let data = d.data();
                    if (data.notes === 'חשבונית זיכוי') data.notes = ''; 
                    if (data.docType === 'delivery_note') monthlyNotes.push(data);
                    else if (data.docType === 'income') monthlyIncome.push(data);
                    else monthlyInvoices.push(data);
                });
                monthlyInvoices.sort((a, b) => (a.supplier || '').localeCompare(b.supplier || '', 'he'));
                monthlyIncome.sort((a, b) => (a.supplier || '').localeCompare(b.supplier || '', 'he') || String(a.invoiceDate || '').localeCompare(String(b.invoiceDate || '')));

                try {
                    const editsSnap = await getDoc(getReportEditsDoc(monthKey));
                    if (outputEpoch !== monthlyOutputEpoch) return;
                    customReportEdits = (editsSnap.exists() && editsSnap.data().edits) ? editsSnap.data().edits : {};
                    monthlyOutputReady = monthKey;
                    if (remoteReportSnapshot(editsSnap) && !outputWriteState.pending.size && outputWriteState.activity === outputLoadActivity) {
                        outputWriteState.confirmed = reportEditsFingerprint(customReportEdits);
                        outputWriteState.rejected = false;
                    }
                } catch (e) { /* אם הטעינה נכשלת, ממשיכים עם עריכות ריקות */ }

                if (outputEpoch !== monthlyOutputEpoch) return;
                populateSupplierSummaryOptions();
                renderEditableReportTable();
                renderPriceAlertsCard();
                renderDeliveryNotes();
                renderIncomeRows();

                if (monthlyInvoices.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="7" style="color:#888;">אין חשבוניות רשומות לחודש זה.</td></tr>';
                    return;
                }

                renderInvoicesRows();
            } catch(e) {
                if (outputEpoch !== monthlyOutputEpoch) return;
                console.error('loadInvoicesForMonth failed:', e);
                tbody.innerHTML = '<tr><td colspan="7" style="color:red;">שגיאה בטעינת החשבוניות.<br><span style="font-size:0.8em; direction:ltr; display:block;">' + esc((e && (e.code || e.name)) || '') + ' ' + esc((e && e.message) || '') + '</span></td></tr>';
            }
        };

        // האם מסמך קיים (ex) הוא כפילות של מסמך חדש (c = {supplier, invoiceNumber, invoiceDate, amount})?
        function isSameDocument(ex, c, isDelivery, isIncome) {
            const exNum = String(ex.invoiceNumber || '').trim(), cNum = String(c.invoiceNumber || '').trim();
            // חשבוניות הכנסה: שדה supplier מכיל את הלקוח (נכתב ידני, יכול להשתנות) או את המנפיק (מילוי AI),
            // ואסור שהבדל בשם יאפשר שמירה כפולה של אותה חשבונית. מצד שני, מספר בלבד אינו הוכחה:
            // פלטפורמות שונות המנפיקות בשם העסק עשויות להחזיק סדרות מספור נפרדות. לכן מספר זהה
            // נחשב כפילות רק כשהסכום או התאריך תואמים (אותה חשבונית בשני מקורות), לא כששניהם שונים.
            if (isIncome && exNum && cNum && exNum === cNum) {
                const exAmt = Number(ex.amount) || 0, cAmt = Number(c.amount) || 0;
                const sameAmt = Math.abs(exAmt - cAmt) < 0.01 && Math.abs(cAmt) >= 0.01;
                const sameDate = Boolean(ex.invoiceDate) && ex.invoiceDate === (c.invoiceDate || '');
                if (sameAmt || sameDate) return true;
            }
            if (ex.supplier !== c.supplier) return false;
            // יש מספר לשני המסמכים: המספר מחליט. מספרים שונים = מסמכים שונים, גם באותו תאריך ובאותו סכום
            if (exNum && cNum) return exNum === cNum;
            const amt = Number(c.amount) || 0;
            if (Math.abs(amt) < 0.01) return false;   // סכום 0 לבדו לא מעיד על כפילות
            if (Math.abs((Number(ex.amount) || 0) - amt) >= 0.01) return false;
            const exDate = ex.invoiceDate || '', cDate = c.invoiceDate || '';
            if (isDelivery) return Boolean(exDate && exDate === cDate);
            return !(exDate && cDate && exDate !== cDate);
        }

        function renderEditableReportTable() {
            queueMonthlyReportOutput();
            const reportTbody = document.getElementById('editableReportTableBody');
            const totalCell = document.getElementById('editableReportTotalCell');
            if (!reportTbody) return;

            const { rows, total, hasCommission, totalWithoutCommission, totalWithCommission } = getFinalReportData();

            if (rows.length === 0) {
                reportTbody.innerHTML = '<tr><td colspan="4" style="color:#888;">אין ספקים ברשימה</td></tr>';
                if (totalCell) totalCell.innerText = '0.00 ₪';
                return;
            }

            // בנייד בלבד: שדות אמצעי תשלום/הערות הם textarea שנמתח לפי התוכן (טקסט ארוך יורד שורה ולא נחתך).
            // בדסקטופ נשאר input רגיל כדי שהתצוגה תהיה זהה לחלוטין למה שהיה.
            const isMobileReport = window.matchMedia('(max-width: 600px)').matches;
            reportTbody.innerHTML = rows.map((r, idx) => {
                const isCredit = Number(r.amount) < 0;
                return `
                    <tr>
                        <td style="font-weight:bold; background:#fafafa;">
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                                <span class="rep-name">${esc(r.name)}</span>
                                <span class="mv-wrap">
                                    <button type="button" class="mv-btn" aria-label="העלה למעלה" ${idx === 0 ? 'disabled' : ''} onclick="moveReportRow(${idx}, -1)">▲</button>
                                    <button type="button" class="mv-btn" aria-label="הורד למטה" ${idx === rows.length - 1 ? 'disabled' : ''} onclick="moveReportRow(${idx}, 1)">▼</button>
                                </span>
                            </div>
                        </td>
                        <td class="editable-cell">
                            <input type="number" step="0.01" value="${r.amount}" 
                                onchange="updateReportEdit('${esc(r.name)}', 'amount', this.value)" 
                                style="${isCredit ? 'color:red; font-weight:bold;' : ''}">
                        </td>
                        <td class="editable-cell">
                            ${isMobileReport
                                ? `<textarea rows="1" oninput="autoGrowReportCell(this)" onchange="updateReportEdit('${esc(r.name)}', 'method', this.value)">${esc(r.method)}</textarea>`
                                : `<input type="text" value="${esc(r.method)}" onchange="updateReportEdit('${esc(r.name)}', 'method', this.value)">`}
                        </td>
                        <td class="editable-cell">
                            ${isMobileReport
                                ? `<textarea rows="1" oninput="autoGrowReportCell(this)" onchange="updateReportEdit('${esc(r.name)}', 'notes', this.value)">${esc(r.notes)}</textarea>`
                                : `<input type="text" value="${esc(r.notes)}" onchange="updateReportEdit('${esc(r.name)}', 'notes', this.value)">`}
                        </td>
                    </tr>`;
            }).join('');
            if (isMobileReport) reportTbody.querySelectorAll('textarea').forEach(autoGrowReportCell);

            if (totalCell) {
                totalCell.innerText = `${total.toFixed(2)} ₪`;
            }
            const commRow = document.getElementById('editableReportCommRow');
            const commCell = document.getElementById('editableReportTotalWithCommCell');
            const totalLabel = document.getElementById('editableReportTotalLabel');
            if (commRow && commCell && totalLabel) {
                commRow.style.display = hasCommission ? '' : 'none';
                totalLabel.innerText = hasCommission ? 'סה"כ ללא עמלה' : 'סה"כ לתשלום נטו';
                if (hasCommission) totalCell.innerText = `${totalWithoutCommission.toFixed(2)} ₪`;
                commCell.innerText = `${totalWithCommission.toFixed(2)} ₪`;
            }
            renderReportIncomeBlock();
        }

        // הזזת ספק למעלה/למטה בדוח החודשי. סדר הדוח נקבע לפי רשימת הספקים, ולכן מעדכנים אותה
        // (וכך גם ייצוא ה-PDF וה-Excel יעקבו אחרי הסדר החדש). ספקים שהופיעו בדוח רק בגלל חשבוניות
        // ולא ברשימה מצטרפים לרשימה בהזזה הראשונה.
        window.moveReportRow = async function(idx, dir) {
            const names = buildReportRows().map(r => r.name);
            const j = idx + dir;
            if (idx < 0 || j < 0 || j >= names.length) return;
            [names[idx], names[j]] = [names[j], names[idx]];
            suppliersList = names;
            renderEditableReportTable();
            try { renderSupplierSelect(); renderSupplierManageList(); } catch (e) { console.warn(e); }
            try {
                await ackOrQueue(setDoc(getSettingsDoc("suppliers_list"), { suppliers: suppliersList }), 8000, "סדר ספקים");
            } catch (e) {
                console.warn("שמירת סדר הספקים נכשלה:", e);
                showToast("⚠️ שמירת הסדר החדש נכשלה - נסה שוב.", "err");
            }
        };

        // שדות אמצעי תשלום/הערות בדוח הספקים: textarea שגדל לפי התוכן, כדי שטקסט ארוך נראה במלואו ולא נחתך
        window.autoGrowReportCell = function(el) {
            if (!el) return;
            el.style.height = 'auto';
            el.style.height = el.scrollHeight + 'px';
        };
        // מעבר בין נייד לדסקטופ (סיבוב/שינוי חלון): מרנדר מחדש כדי להחליף input<->textarea; באותו מצב רק מעדכן גבהים
        let reportLastMobile = window.matchMedia('(max-width: 600px)').matches;
        window.addEventListener('resize', () => {
            const mob = window.matchMedia('(max-width: 600px)').matches;
            if (mob !== reportLastMobile) {
                reportLastMobile = mob;
                renderEditableReportTable();
            } else if (mob) {
                document.querySelectorAll('#editableReportTable textarea').forEach(autoGrowReportCell);
            }
        });

        // מצב "עריכת סדר" בדוח הספקים: החיצים מוסתרים בדרך כלל (בנייד) כדי לפנות רוחב לטקסט,
        // ומוצגים רק אחרי לחיצה על הכפתור. בדסקטופ הכפתור מוסתר ב-CSS והחיצים גלויים תמיד.
        window.toggleReportReorder = function() {
            const tbl = document.getElementById('editableReportTable');
            const btn = document.getElementById('reorderToggleBtn');
            if (!tbl) return;
            const on = tbl.classList.toggle('reorder-on');
            if (btn) btn.textContent = on ? '✅ סיום סידור' : '↕️ שנה סדר';
        };

        window.updateReportEdit = function(supplierName, field, value) {
            if (!customReportEdits[supplierName]) {
                customReportEdits[supplierName] = {};
            }
            if (field === 'amount') {
                customReportEdits[supplierName].amount = parseFloat(value) || 0;
            } else if (field === 'method') {
                customReportEdits[supplierName].method = value;
            } else if (field === 'notes') {
                customReportEdits[supplierName].notes = value;
            }
            renderEditableReportTable();
            persistReportEdits(getSelectedInvoiceMonth());
        };

        // חשבונית "חיצונית" - שולמה מחוץ לעסק (אמצעי התשלום מכיל "חיצוני"): נשמרת, נערכת ומודפסת כרגיל,
        // אבל לא נספרת בסכומי דוח הספקים, בסיכום הספק ובגרפי ההוצאות.
        const PAY_SHORT = { 'כרטיס אשראי': 'כ"א', 'הוראת קבע': 'ה"ק', 'העברה בנקאית': 'ה"ב' };
        const payLabel = pm => { const t = String(pm == null ? '' : pm).trim(); return PAY_SHORT[t] || String(pm == null ? '' : pm); };
        (function setupPaymentSelect() {
            const sel = document.getElementById('invoicePaymentMethodInput');
            if (!sel || sel.tagName !== 'SELECT') return;
            const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
            // Keep only the current legacy value, never choices left behind by earlier forms.
            const removedChoices = new Set(['אשראי', 'Visa Credit', 'ששון']);
            Object.defineProperty(sel, 'value', {
                configurable: true,
                get() { return desc.get.call(this); },
                set(v) {
                    v = (v == null) ? '' : String(v);
                    this.querySelectorAll('option[data-extra]').forEach(o => o.remove());
                    if (v && !Array.from(this.options).some(o => o.value === v)) {
                        const o = document.createElement('option');
                        o.value = v;
                        o.dataset.extra = '1';
                        if (removedChoices.has(v.trim())) {
                            // Preserve historical data on save without offering it for new selection.
                            o.hidden = true;
                            o.textContent = (v.trim() === 'ששון') ? 'ערך קודם (ללא שינוי)' : PAY_SHORT['כרטיס אשראי'];
                        } else {
                            o.textContent = payLabel(v);
                        }
                        this.appendChild(o);
                    }
                    desc.set.call(this, v);
                }
            });
        })();
        window.editRecognizedItemName = function(i, v) {
            const it = recognizedItemsList[i];
            if (!it) return;
            it.name = String(v == null ? '' : v).trim() || it.name;   // שם ריק לא נשמר
        };
        function itemsEditHtml() {
            return recognizedItemsList.map((it, i) =>
                `<div class="item-edit-row">• <input type="text" class="item-name-input" value="${esc(it.name)}" aria-label="שם הפריט" autocomplete="off" onchange="editRecognizedItemName(${i}, this.value)"> <span class="item-meta">כמות: ${esc(it.quantity || 1)}${it.price ? ' (' + it.price + ' ₪)' : ''}</span></div>`
            ).join('');
        }
        const isExternalPayment = pm => String(pm || '').indexOf('חיצוני') !== -1;

        // בונה שורה לכל ספק ברשימה (גם בלי חשבוניות), ואחריהם ספקים שאינם ברשימה אך יש להם חשבוניות
        function buildReportRows() {
            const bySupplier = {};
            monthlyInvoices.forEach(inv => {
                if (!bySupplier[inv.supplier]) {
                    bySupplier[inv.supplier] = { amount: 0, methods: new Set(), notes: [] };
                }
                if (!isExternalPayment(inv.paymentMethod)) bySupplier[inv.supplier].amount += Number(inv.amount) || 0;   // חשבונית חיצונית לא נספרת בסכום הדוח
                if (inv.paymentMethod) bySupplier[inv.supplier].methods.add(inv.paymentMethod);
                if (inv.notes && inv.notes !== 'חשבונית זיכוי') bySupplier[inv.supplier].notes.push(inv.notes);
            });

            const orderedNames = [...suppliersList, ...Object.keys(bySupplier).filter(s => !suppliersList.includes(s))];

            return orderedNames.map(name => {
                const info = bySupplier[name];
                const edited = customReportEdits[name] || {};
                const hasInvoices = !!info;
                let amount = edited.amount !== undefined ? edited.amount : (hasInvoices ? info.amount : '');
                const method = edited.method !== undefined ? edited.method : (hasInvoices ? (Array.from(info.methods).map(payLabel).join(', ') || '') : '');
                const notes = edited.notes !== undefined ? edited.notes : (hasInvoices ? (info.notes.join(' | ') || '') : '');
                return { name, amount, method, notes };
            });
        }

        // ספקים שאמצעי התשלום שלהם מסומן "עמלה": הסכום שלהם נכלל ב"כולל עמלה" ולא נכלל ב"ללא עמלה"
        const isCommissionRow = (r) => String(r.method || '').indexOf('עמלה') !== -1;

        function getFinalReportData() {
            const rows = buildReportRows();
            const total = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
            const commission = rows.filter(isCommissionRow).reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
            const hasCommission = rows.some(isCommissionRow);
            return { rows, total, commission, hasCommission, totalWithoutCommission: total - commission, totalWithCommission: total };
        }

        // Monthly report presentation only. Legacy inputs, ordering and writers still use buildReportRows().
        let monthlyOutputEpoch = 0, monthlyOutputReady = '';
        const outputOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);
        const outputText = (x) => String(x ?? '');
        const outputCents = (x) => {
            const n = Number(x);
            if (!Number.isFinite(n)) return 0;
            return Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100);
        };
        const outputCurrency = (cents) => `${(cents / 100).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₪`;
        const outputIsCommission = x => outputText(x).includes('עמלה');
        const outputExcludedLabel = 'חיצוני מחשבוניות · לא נספר';
        // On mixed-source rows, only a single recognized value entered on the report is unambiguous.
        // The selector is read only for its existing accepted labels; it is not modified.
        function explicitMixedReportMethod(method) {
            const label = outputText(method).trim();
            if (!label) return false;
            const options = document.getElementById('invoicePaymentMethodInput')?.options || [];
            return Array.from(options).some(o => !o.hasAttribute('data-extra') && o.value && o.value !== 'הכנסה' &&
                (o.value === label || payLabel(o.value) === label));
        }
        function mixedReportExplanation(names) {
            const who = names.map(n => '״' + n + '״').join(', ');
            return 'נדרשת בחירה לפני ייצוא סופי. ספקים לבדיקה: ' + who + '. ' +
                'בשורות האלה הוזן סכום ידני אחד, אבל החשבוניות כוללות סוגי תשלום שונים. אי אפשר לדעת מה מתוך הסכום רגיל, עמלה או חיצוני. ' +
                'אם הסכום באמת משלב סוגים, אין צורך לסווג אותו. לחיצה על ייצוא תפתח תצוגה מקדימה של קובץ לפי החשבוניות במקום הסכום הידני. אפשר לבטל בלי להפיק קובץ. השורות והסכומים לא שונו.';
        }
        function monthlyReportOutput(sourceOnlyFor = null) {
            if (!appUnlocked || monthlyOutputReady !== getSelectedInvoiceMonth()) return null;
            const groups = new Map();
            monthlyInvoices.forEach(inv => {
                if (!inv || inv.docType === 'income' || inv.docType === 'delivery_note' || !inv.supplier) return;
                let g = groups.get(inv.supplier);
                if (!g) {
                    g = { eligible: 0, commission: 0, eligibleCount: 0, commissionCount: 0, external: 0, externalCount: 0, externalNotes: [], eligibleNotes: [], methods: new Set() };
                    groups.set(inv.supplier, g);
                }
                const cents = outputCents(inv.amount);
                const note = inv.notes && inv.notes !== 'חשבונית זיכוי' ? inv.notes : '';
                if (isExternalPayment(inv.paymentMethod)) {
                    g.external += cents;
                    g.externalCount++;
                    if (note) g.externalNotes.push(note);
                } else {
                    g.eligible += cents;
                    g.eligibleCount++;
                    if (inv.paymentMethod) g.methods.add(payLabel(inv.paymentMethod));
                    if (note) g.eligibleNotes.push(note);
                    if (outputIsCommission(inv.paymentMethod)) { g.commission += cents; g.commissionCount++; }
                }
            });
            const editable = buildReportRows(), core = [], external = [], unresolvedMixed = [];
            const inlineExternal = new Map();
            let total = 0, commission = 0, hasCommission = false;
            for (const row of editable) {
                const g = groups.get(row.name), edit = outputOwn(customReportEdits, row.name) ? customReportEdits[row.name] : null;
                const hasManualAmount = outputOwn(edit, 'amount') && edit.amount !== null && edit.amount !== '' && edit.amount !== undefined;
                const useInvoiceSource = Boolean(sourceOnlyFor?.has(row.name));
                const amountEdited = !useInvoiceSource && hasManualAmount;
                const methodEdited = !useInvoiceSource && outputOwn(edit, 'method');
                const notesEdited = outputOwn(edit, 'notes');
                const mixedSources = Boolean(g && ((g.commissionCount > 0 && g.eligibleCount > g.commissionCount) ||
                    (g.externalCount > 0 && g.eligibleCount > 0)));
                const needsReview = amountEdited && mixedSources && !(methodEdited && explicitMixedReportMethod(edit.method));
                if (needsReview) unresolvedMixed.push(row.name);
                const manualExcluded = methodEdited && isExternalPayment(edit.method);
                const ownAmount = amountEdited ? outputCents(edit.amount) : (g?.eligible || 0);
                const active = amountEdited || Boolean(g?.eligibleCount);
                const method = methodEdited ? outputText(edit.method) : (g ? [...g.methods].join(', ') : '');
                const baseNotes = notesEdited ? outputText(edit.notes) : (g ? g.eligibleNotes.join(' | ') : row.notes);
                const notes = useInvoiceSource
                    ? [`סכום לפי החשבוניות. סכום ידני שלא נכלל: ${outputCurrency(outputCents(edit.amount))}.`, baseNotes].filter(Boolean).join(' ')
                    : baseNotes;
                const contribution = manualExcluded ? 0 : ownAmount;
                const commissionApplicable = active && !manualExcluded && (methodEdited ? outputIsCommission(method) : Boolean(g?.commissionCount));
                // Without an edited amount or method, preserve accounting of the underlying commission invoices.
                // An override that affects a row keeps the legacy row-level commission interpretation.
                const fee = commissionApplicable ? (methodEdited || amountEdited ? ownAmount : g.commission) : 0;
                total += contribution;
                commission += fee;
                hasCommission ||= commissionApplicable;
                const primary = { name: row.name, amount: active ? ownAmount / 100 : '', method, notes, excluded: manualExcluded, expenseCents: contribution, commissionCents: fee,
                    suppressExport: Boolean(g?.externalCount && !active && !methodEdited && !notesEdited), sourceOnly: false, needsReview };
                core.push(primary);
                // Screen presentation only; retain original rows and all output data for Excel and PDF.
                if (g?.externalCount && !g.eligibleCount && ownAmount === 0 && (!hasManualAmount || Number(edit.amount) === 0)) {
                    inlineExternal.set(primary, {
                        amount: outputOwn(edit, 'amount') ? (hasManualAmount ? outputCurrency(outputCents(edit.amount)) : 'ריק') : null,
                        amountWasZero: hasManualAmount && Number(edit.amount) === 0,
                        method: methodEdited ? (outputText(edit.method).trim() ? outputText(edit.method) : 'ריק') : null,
                        notes: notesEdited ? (outputText(edit.notes).trim() ? outputText(edit.notes) : 'ריק') : null,
                    });
                }
                if (g?.externalCount) external.push({ name: row.name, amount: g.external / 100, method: outputExcludedLabel, notes: g.externalNotes.join(' | '), excluded: true, expenseCents: 0, sourceOnly: true });
            }
            return { core, external, unresolvedMixed, inlineExternal, rows: [...core.filter(r => !r.suppressExport), ...external], total, commission, hasCommission, monthKey: monthlyOutputReady,
                income: monthlyIncome.slice() };
        }
        let monthlyOutputObserver = null;
        function keepReportTextareasVisible(body) {
            const table = body.closest('table');
            const measure = () => {
                for (const field of body.querySelectorAll('textarea')) {
                    field.style.minHeight = '1.65em';
                    if (table?.offsetWidth) window.autoGrowReportCell(field);
                }
            };
            measure();
            if (!monthlyOutputObserver && table && typeof ResizeObserver === 'function') {
                let width = table.offsetWidth;
                monthlyOutputObserver = new ResizeObserver(() => {
                    const nextWidth = table.offsetWidth;
                    if (nextWidth === width) return;
                    width = nextWidth;
                    if (nextWidth) measure();
                });
                monthlyOutputObserver.observe(table);
            }
        }
        // Keep saved zero or blank values readable under the external source subtotal.
        // On screen, reuse its existing editable row as the summary without moving or replacing its controls.
        const expandedExternalEditRows = new WeakSet();
        function showExternalSubtotalInSupplierRow(row, source, saved) {
            if (!row?.querySelector('.rep-name') || row.cells.length !== 4) return false;
            const fields = Array.from(row.cells).slice(1).map(cell => cell.querySelector('input, textarea'));
            if (fields.some(field => !field)) return false;
            const label = document.createElement('button');
            label.type = 'button';
            label.dataset.reportOutputOnly = '';
            label.style.cssText = 'display:block;margin:.25em 0 0;min-height:28px;padding:.15em .25em;color:#294f70;background:#eef5fa;border:1px solid #c7d8e5;border-radius:4px;font-size:.78em;white-space:normal;overflow-wrap:anywhere';
            row.cells[0].appendChild(label);
            const markers = [outputCurrency(0), 'חיצוני', ''].map((text, i) => {
                const marker = document.createElement(i === 0 ? 'bdi' : 'span');
                if (i === 0) marker.dir = 'ltr';
                marker.dataset.reportOutputOnly = '';
                marker.style.cssText = 'display:block;color:#334155;white-space:normal;overflow-wrap:anywhere';
                marker.textContent = text;
                if (i === 2) {
                    const externalLine = document.createElement('span');
                    externalLine.style.cssText = 'display:block;font-weight:600';
                    const externalAmount = document.createElement('bdi');
                    externalAmount.dir = 'ltr';
                    externalAmount.textContent = outputCurrency(outputCents(source.amount));
                    externalLine.append('חיצוני', document.createElement('br'), externalAmount, document.createElement('br'), 'לא נספר');
                    marker.appendChild(externalLine);
                    if (source.notes) {
                        const invoiceNote = document.createElement('span');
                        invoiceNote.style.cssText = 'display:block;margin-top:.25em';
                        invoiceNote.textContent = 'הערת חשבונית: ' + source.notes;
                        marker.appendChild(invoiceNote);
                    }
                }
                row.cells[i + 1].insertBefore(marker, fields[i]);
                return marker;
            });
            const savedLabels = ['סכום ידני שמור', 'אמצעי תשלום שמור', 'הערה שמורה'];
            [saved.amount, saved.method, saved.notes].forEach((text, i) => {
                if (text === null) return;
                const subline = document.createElement('span');
                subline.dataset.reportOutputOnly = '';
                subline.style.cssText = 'display:block;border-top:1px solid #dce4ed;padding-top:.2em;margin-top:.25em;color:#41506a;font-size:.82em;white-space:normal;overflow-wrap:anywhere';
                if (i === 0 && saved.amountWasZero) {
                    subline.textContent = 'נשמר ידנית';
                } else {
                    subline.textContent = savedLabels[i] + ': ';
                    const value = document.createElement('bdi');
                    value.textContent = text;
                    subline.appendChild(value);
                }
                row.cells[i + 1].insertBefore(subline, fields[i]);
                markers.push(subline);
            });
            const setOpen = open => {
                if (open) expandedExternalEditRows.add(row);
                else expandedExternalEditRows.delete(row);
                label.textContent = open ? 'חזרה לתצוגה' : 'עריכת שורת ספק';
                label.setAttribute('aria-label', label.textContent + ': ' + source.name);
                markers.forEach(marker => { marker.style.display = open ? 'none' : 'block'; });
                label.setAttribute('aria-expanded', String(open));
                fields.forEach(field => {
                    field.dataset.reportInlineField = '';
                    if (open) {
                        field.style.removeProperty('display');
                        if (field.tagName === 'TEXTAREA') window.autoGrowReportCell(field);
                    } else field.style.setProperty('display', 'none');
                });
            };
            setOpen(expandedExternalEditRows.has(row));
            label.addEventListener('click', () => setOpen(!expandedExternalEditRows.has(row)));
            return true;
        }
        function paintMonthlyReportOutput() {
            const body = document.getElementById('editableReportTableBody');
            if (!body) return;
            body.querySelectorAll('[data-report-output-only]').forEach(n => n.remove());
            body.querySelectorAll('[data-report-inline-field]').forEach(field => {
                field.style.removeProperty('display');
                delete field.dataset.reportInlineField;
            });
            document.getElementById('mixedMonthlyExportNotice')?.remove();
            keepReportTextareasVisible(body);
            const model = monthlyReportOutput();
            const totalCell = document.getElementById('editableReportTotalCell');
            const commCell = document.getElementById('editableReportTotalWithCommCell');
            const commRow = document.getElementById('editableReportCommRow');
            const label = document.getElementById('editableReportTotalLabel');
            if (!model) {
                if (totalCell) totalCell.innerText = 'ממתין לנתוני הדוח';
                if (commRow) commRow.style.display = 'none';
                if (commCell) commCell.textContent = '';
                if (label) label.innerText = 'סה"כ לתשלום נטו';
                return;
            }
            if (totalCell) totalCell.innerText = outputCurrency(model.total - model.commission);
            if (commRow) commRow.style.display = model.hasCommission ? '' : 'none';
            if (commCell) commCell.innerText = outputCurrency(model.total);
            if (label) label.innerText = model.hasCommission ? 'סה"כ ללא עמלה' : 'סה"כ לתשלום נטו';
            const originalRows = Array.from(body.rows);
            // Merge only a zero/blank row sourced exclusively from external invoices. Actual duplicates,
            // suppliers with regular invoices (even when net-zero), and nonzero manual amounts are untouched.
            // A save can rebuild the editable grid in a different order from the output model.
            const rowsByName = new Map(), inlineByName = new Map(), mergedNames = new Set();
            originalRows.forEach(row => {
                const name = row.querySelector('.rep-name')?.textContent;
                if (name !== undefined) rowsByName.set(name, rowsByName.has(name) ? null : row);
            });
            model.core.forEach(r => {
                const saved = model.inlineExternal.get(r), row = rowsByName.get(r.name);
                inlineByName.set(r.name, inlineByName.has(r.name) || !saved || !row ? null : { row, saved });
            });
            model.external.forEach(r => {
                const entry = inlineByName.get(r.name);
                if (entry && showExternalSubtotalInSupplierRow(entry.row, r, entry.saved)) {
                    mergedNames.add(r.name);
                }
            });
            model.core.forEach((r, i) => {
                if (mergedNames.has(r.name) || (!r.excluded && !r.needsReview)) return;
                const row = rowsByName.get(r.name) || (originalRows[i]?.querySelector('.rep-name')?.textContent === r.name ? originalRows[i] : null);
                if (!row) return;
                const badge = document.createElement('small');
                badge.dataset.reportOutputOnly = '';
                badge.style.cssText = 'display:block;font-weight:normal;color:#5b6672;overflow-wrap:anywhere';
                badge.textContent = r.needsReview ? 'סכום ידני בשורה מעורבת · ייצוא סופי בהמתנה' : 'לא נספר בסכום';
                row.cells[0].appendChild(badge);
            });
            model.external.forEach(r => {
                const entry = inlineByName.get(r.name);
                if (entry && mergedNames.has(r.name)) return;
                const tr = document.createElement('tr');
                tr.dataset.reportOutputOnly = '';
                tr.dataset.reportExternalSource = '';
                tr.style.cssText = 'background:#f4f6f8;color:#334155';
                for (const text of [r.name, outputCurrency(outputCents(r.amount)), r.method, r.notes]) {
                    const td = document.createElement('td');
                    td.style.cssText = 'white-space:normal;overflow-wrap:anywhere';
                    td.textContent = text;
                    tr.appendChild(td);
                }
                body.appendChild(tr);
            });
            if (model.unresolvedMixed.length) {
                const actions = document.querySelector('[onclick="exportInvoicesToExcel()"]')?.parentElement;
                const notice = document.createElement('p');
                notice.id = 'mixedMonthlyExportNotice';
                notice.setAttribute('role', 'status');
                notice.style.cssText = 'color:#732e11;background:#fff7ed;border:1px solid #bd7437;border-radius:6px;padding:8px;line-height:1.5;overflow-wrap:anywhere';
                notice.textContent = mixedReportExplanation(model.unresolvedMixed);
                actions?.before(notice);
            }
            // Repaint a previously chosen supplier without touching the picker or product data.
            if (document.getElementById('supplierSummarySelect')?.value) window.renderSupplierSummary();
        }
        let monthlyReportPaintQueued = false;
        function queueMonthlyReportOutput() {
            if (monthlyReportPaintQueued) return;
            monthlyReportPaintQueued = true;
            queueMicrotask(() => {
                monthlyReportPaintQueued = false;
                // An optional presentation failure must not interrupt the unchanged legacy save path.
                try { paintMonthlyReportOutput(); } catch (e) { console.warn('Monthly report presentation unavailable', e); }
            });
        }
        function reportOutputMethod(row) {
            if (row.sourceOnly) return row.method;
            return row.excluded ? `${row.method || 'חיצוני'} · לא נספר` : row.method;
        }

        function populateSupplierSummaryOptions() {
            const selectEl = document.getElementById('supplierSummarySelect');
            if (!selectEl) return;

            const uniqueSuppliers = [...new Set(monthlyInvoices.map(i => i.supplier))].sort((a,b)=>a.localeCompare(b,'he'));
            
            if (uniqueSuppliers.length === 0) {
                selectEl.innerHTML = '<option value="">-- אין ספקים בחודש זה --</option>';
                document.getElementById('supplierSummaryDisplay').classList.add('hidden');
                return;
            }

            selectEl.innerHTML = '<option value="">-- בחר ספק להצגה בפירוט --</option>' +
                uniqueSuppliers.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
            
            document.getElementById('supplierSummaryDisplay').classList.add('hidden');
        }

        window.renderSupplierSummary = function() {
            const selectEl = document.getElementById('supplierSummarySelect');
            const displayEl = document.getElementById('supplierSummaryDisplay');
            const selectedSupplier = selectEl.value;

            if (!selectedSupplier) {
                displayEl.classList.add('hidden');
                return;
            }

            const supplierInvoices = monthlyInvoices.filter(i => i.supplier === selectedSupplier);
            let totalAmount = 0;
            const itemMap = {};

            supplierInvoices.forEach(inv => {
                const invAmt = Number(inv.amount) || 0;
                if (!isExternalPayment(inv.paymentMethod)) totalAmount += invAmt;   // חשבונית חיצונית לא נספרת בסה"כ לתשלום
                const isCredit = invAmt < 0;

                if (Array.isArray(inv.items)) {
                    inv.items.forEach(it => {
                        const itemName = (it.name || 'פריט ללא שם').trim();
                        let qty = Number(it.quantity) || 1;
                        let price = Number(it.price) || 0;

                        if (isCredit) {
                            qty = -Math.abs(qty);
                            price = -Math.abs(price);
                        }

                        if (!itemMap[itemName]) {
                            itemMap[itemName] = { quantity: 0, totalPrice: 0 };
                        }
                        itemMap[itemName].quantity += qty;
                        itemMap[itemName].totalPrice += price;
                    });
                }
            });

            const reportModel = monthlyReportOutput();
            const projectedExpense = reportModel?.core.find(r => r.name === selectedSupplier)?.expenseCents;
            const itemsList = Object.keys(itemMap);
            let itemsHtml = '';

            if (itemsList.length === 0) {
                itemsHtml = '<p style="color:#666; font-size:0.85em; margin:4px 0;">לא זוהו פריטים בטקסט תחת ספק זה בחודש הנוכחי.</p>';
            } else {
                itemsHtml = itemsList.map(name => {
                    const data = itemMap[name];
                    return `<div style="padding:4px 0; border-bottom:1px dashed #e0e0e0; font-size:0.85em;">
                        • <b>${esc(name)}</b> - כמות מצטברת: <b>${data.quantity}</b> ${data.totalPrice !== 0 ? '| סכום: <b>' + data.totalPrice.toFixed(2) + ' ₪</b>' : ''}
                    </div>`;
                }).join('');
            }

            displayEl.innerHTML = `
                <h4 style="margin:0 0 6px 0; color:#1877f2;">סיכום ספציפי: ${esc(selectedSupplier)}</h4>
                <div style="font-size:0.9em; font-weight:bold; margin-bottom:8px;">
                    מספר חשבוניות: ${supplierInvoices.length} | סה"כ לתשלום נטו: <span style="color:${totalAmount < 0 ? '#d9534f' : '#27ae60'};">${projectedExpense === undefined ? `${totalAmount.toFixed(2)} ₪` : esc(outputCurrency(projectedExpense))}</span>
                </div>
                <div style="background:white; border:1px solid #e0e0e0; border-radius:6px; padding:8px; max-height:200px; overflow-y:auto;">
                    <div style="font-size:0.8em; font-weight:bold; color:#555; margin-bottom:4px;">פירוט מוצרים מצטבר:</div>
                    ${itemsHtml}
                </div>
            `;
            displayEl.classList.remove('hidden');
        };

        window.searchAndSummarizeItems = function() {
            const queryText = (document.getElementById('itemSearchQuery').value || '').trim().toLowerCase();
            const resultsBox = document.getElementById('itemSearchResults');

            if (!queryText) {
                alert("אנא הכנס שם פריט לחיפוש.");
                return;
            }

            let totalQuantity = 0;
            let totalCost = 0;
            let matchDetails = [];

            monthlyInvoices.forEach(inv => {
                const invoiceAmount = Number(inv.amount) || 0;
                const isCreditInvoice = invoiceAmount < 0;

                if (Array.isArray(inv.items)) {
                    inv.items.forEach(it => {
                        if (it.name && it.name.toLowerCase().includes(queryText)) {
                            let qty = Number(it.quantity) || 1;
                            let price = Number(it.price) || 0;

                            if (isCreditInvoice) {
                                qty = -Math.abs(qty);
                                price = -Math.abs(price);
                            }

                            totalQuantity += qty;
                            totalCost += price;
                            matchDetails.push(`• ספק: <b>${esc(inv.supplier)}</b> | כמות: ${qty} | מחיר: ${price !== 0 ? price.toFixed(2) + ' ₪' : 'לא מפורט'}${isCreditInvoice ? ' (זיכוי)' : ''}`);
                        }
                    });
                }
            });

            resultsBox.classList.remove('hidden');
            if (matchDetails.length === 0) {
                resultsBox.innerHTML = `לא נמצאו פריטים תואמים ל-"<b>${esc(queryText)}</b>" בחודש הנוכחי.`;
            } else {
                resultsBox.innerHTML = `
                    <b>תוצאות חיפוש "${esc(queryText)}":</b><br>
                    • סה"כ יחידות/כמות שנרכשה נטו: <b>${totalQuantity}</b><br>
                    ${totalCost !== 0 ? '• סה"כ סכום פריטים אלו נטו: <b>' + totalCost.toFixed(2) + ' ₪</b><br>' : ''}
                    <hr style="border:0; border-top:1px solid #ccc; margin:6px 0;">
                    <b>פירוט הרכישות והזיכויים:</b><br>
                    ${matchDetails.join('<br>')}
                `;
            }
        };

        async function invoicePrintRegions(inv, dims) {
            const layout = inv.printLayout;
            if (layout && layout.v === 1 && layout.w === dims.w && layout.h === dims.h && Array.isArray(layout.regions) && layout.regions.length) {
                let end = 0;
                const valid = layout.regions.every(r => {
                    const ok = Number.isInteger(r.y) && Number.isInteger(r.h) && r.y >= end && r.y - end <= 10 && r.h > 0 && r.y + r.h <= dims.h;
                    end = r.y + r.h; return ok;
                });
                if (valid && layout.regions[0].y === 0 && end === dims.h) return layout.regions;
            }
            const n = Number(inv.pageCount) || 1;
            const joined = n > 1 || ([600, 800].includes(dims.w) && dims.h / dims.w > 1.9);
            if (!joined) return [{ y: 0, h: dims.h }];
            let src = inv.imageUrl, revoke = false;
            try {
                if (!/^(data:|blob:)/.test(src)) {
                    const r = await fetch(src + (src.includes('?') ? '&' : '?') + 'printcb=' + Date.now(), {
                        mode: 'cors', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000)
                    });
                    if (!r.ok) throw new Error('image HTTP ' + r.status);
                    src = URL.createObjectURL(await r.blob());
                    revoke = true;
                }
                const im = await loadCropImgEl(src);
                const canvas = document.createElement('canvas');
                canvas.width = im.naturalWidth; canvas.height = im.naturalHeight;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                ctx.drawImage(im, 0, 0);
                const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const gaps = []; let start = -1;
                for (let y = 0; y <= canvas.height; y++) {
                    let count = 0, samples = 0;
                    if (y < canvas.height) for (let x = 0; x < canvas.width; x += 4) {
                        const i = (y * canvas.width + x) * 4;
                        const r = data[i], g = data[i + 1], b = data[i + 2], mean = (r + g + b) / 3;
                        samples++;
                        if (Math.max(r,g,b) - Math.min(r,g,b) <= 8 && mean >= 190 && mean <= 217) count++;
                    }
                    const grey = samples > 0 && count / samples >= 0.98;
                    if (grey && start < 0) start = y;
                    if (!grey && start >= 0) {
                        // Six-pixel JPEG separator; keep compression fringe with its source page.
                        if (y - start >= 2 && y - start <= 10 && start > canvas.width * 0.4 && y < canvas.height - canvas.width * 0.4)
                            gaps.push({ start, end: y });
                        start = -1;
                    }
                }
                if (!gaps.length || (n > 1 && gaps.length !== n - 1)) throw new Error('ambiguous source page boundaries');
                const regions = []; let y = 0;
                for (const gap of gaps) {
                    if (gap.start - y < canvas.width * 0.4) throw new Error('ambiguous source page size');
                    regions.push({ y, h: gap.start - y }); y = gap.end;
                }
                regions.push({ y, h: canvas.height - y });
                return regions;
            } finally { if (revoke) URL.revokeObjectURL(src); }
        }

        // הדפסת חשבוניות שהגיעו מהמייל (אושרו ונשמרו) לרואה החשבון:
        // פותח את חלון ההדפסה עם כל חשבוניות החודש מהמייל - עמוד A4 לכל חשבונית
        // (מסמך רב-עמודי מתחלק לעמודים נפרדים), כותרת עם ספק, מספר, תאריך וסכום.
        // בחלון ההדפסה בוחרים מדפסת או "שמירה כ-PDF" ושולחים לרואה החשבון.
        // לא משתמש ב-canvas כי תמונות מ-Firebase Storage נחסמות ב-CORS - לכן DOM + window.print.
        window.exportEmailInvoicesToPDF = async function() {
            const emailInvs = monthlyInvoices
                .filter(i => needsInvoicePrint(i))
                .sort((a, b) => String(a.invoiceDate || '').localeCompare(String(b.invoiceDate || '')));
            if (emailInvs.length === 0) {
                // הודעה בתוך הדף ולא alert - בחלק מהמכשירים alert באפליקציה מותקנת מציג דף לבן
                showToast("אין חשבוניות הוצאות שמסומנות להדפסה בחודש זה.", "err");
                return;
            }
            const btn = document.getElementById('emailInvPdfBtn');
            const origText = btn ? btn.innerText : '';
            if (btn) btn.disabled = true;
            const monthKey = getSelectedInvoiceMonth();
            const monthNames = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
            const [yy, mm] = monthKey.split('-');
            const monthTitle = `חודש: ${monthNames[parseInt(mm)-1]} ${yy}`;

            const PAGE_W_MM = 180;        // רוחב התוכן בעמוד A4

            let area = document.getElementById('emailPrintArea');
            if (area) area.remove();
            area = document.createElement('div');
            area.id = 'emailPrintArea';

            const waitImgs = [];
            let noImgCount = 0;
            const legacyPrintInvoices = [];

            const loadOne = (url) => new Promise((resolve) => {
                const im = new Image();
                im.onload = () => resolve({ w: im.naturalWidth, h: im.naturalHeight });
                im.onerror = () => resolve(null);
                setTimeout(() => resolve(null), 20000);
                im.src = url;
            });

            for (let idx = 0; idx < emailInvs.length; idx++) {
                const inv = emailInvs[idx];
                if (btn) btn.innerText = `מכין להדפסה... ${idx + 1}/${emailInvs.length}`;
                const amt = Number(inv.amount) || 0;
                const isCredit = amt < 0;
                const dateTxt = inv.invoiceDate ? inv.invoiceDate.split('-').reverse().join('/') : '-';
                const headerHtml = `
                    <div style="text-align:center; border-bottom:2px solid #2c3e50; padding-bottom:1mm; margin-bottom:2mm; font-family:Arial, sans-serif; line-height:1.15;">
                        <div style="font-size:10pt; font-weight:bold;">חשבונית להדפסה - ${esc(inv.supplier || '')}</div>
                        <div style="font-size:8pt; color:#555; margin-top:0.5mm;">
                            מספר: <b>${esc(inv.invoiceNumber || '-')}</b>
                            &nbsp;|&nbsp; תאריך: <b>${esc(dateTxt)}</b>
                            &nbsp;|&nbsp; סכום: <b style="${isCredit ? 'color:red;' : ''}">${amt.toFixed(2)} \u20AA${isCredit ? ' (זיכוי)' : ''}</b>
                        </div>
                        <div style="font-size:7pt; color:#777; margin-top:0.5mm;">${monthTitle} | חשבונית ${idx + 1} מתוך ${emailInvs.length}</div>
                    </div>`;

                const dims = inv.imageUrl ? await loadOne(inv.imageUrl) : null;

                if (!dims) {
                    noImgCount++;
                    const page = document.createElement('div');
                    page.className = 'email-print-page';
                    page.innerHTML = headerHtml + `<div style="padding:10mm; text-align:center; color:#888; border:1px dashed #bbb; font-family:Arial, sans-serif;">${inv.imageUrl ? 'לא הצלחתי לטעון את התמונה - אפשר לראות אותה בלחצן "תמונה" בטבלה.' : 'אין תמונה מצורפת לחשבונית זו.'}</div>`;
                    area.appendChild(page);
                    continue;
                }

                let regions;
                try {
                    regions = await invoicePrintRegions(inv, dims);
                } catch (e) {
                    // Preserve the prior continuous-image print path for unrecovered legacy scans.
                    // Never guess equal page heights. Ask before printing this known limitation.
                    legacyPrintInvoices.push(inv.invoiceNumber || inv.supplier || String(idx + 1));
                    console.warn('using legacy continuous image pagination', e);
                    regions = [];
                    const fullH = dims.h / dims.w * PAGE_W_MM;
                    let consumed = 0;
                    while (consumed < fullH - 0.01) {
                        const sliceH = Math.min(regions.length ? 240 : 215, fullH - consumed);
                        regions.push({ y: consumed * dims.w / PAGE_W_MM, h: sliceH * dims.w / PAGE_W_MM, continuous: true });
                        consumed += sliceH;
                    }
                }
                for (let pageIdx = 0; pageIdx < regions.length; pageIdx++) {
                    const region = regions[pageIdx];
                    const isFirst = pageIdx === 0;
                    // Each source page stays whole. No content-based trimming or empty-page deletion.
                    const maxH = isFirst ? 263 : 273;
                    const imgW = region.continuous ? PAGE_W_MM : Math.min(PAGE_W_MM, maxH * dims.w / region.h);
                    const dispH = region.h * imgW / dims.w;
                    const page = document.createElement('div');
                    page.className = 'email-print-page';
                    if (isFirst) page.innerHTML = headerHtml;
                    const wrap = document.createElement('div');
                    wrap.className = 'email-print-slice';
                    wrap.style.cssText = `overflow:hidden; position:relative; height:${dispH}mm; width:${imgW}mm; margin:0 auto;`;
                    const img = document.createElement('img');
                    img.src = inv.imageUrl;
                    img.style.cssText = `position:absolute; left:0; top:-${region.y * imgW / dims.w}mm; width:${imgW}mm; max-width:none; height:auto; display:block;`;
                    wrap.appendChild(img);
                    page.appendChild(wrap);
                    area.appendChild(page);
                    waitImgs.push(img);
                }
            }

            if (legacyPrintInvoices.length && !await appConfirm(`למסמכים הבאים עדיין אין חלוקת עמודים משוחזרת: ${legacyPrintInvoices.join(', ')}. הם יודפסו בשיטה הישנה, כולל כל התוכן, וייתכנו דפי המשך עם פס בלבד. להמשיך בהדפסה?`)) {
                if (btn) { btn.disabled = false; btn.innerText = origText; }
                return;
            }
            document.body.appendChild(area);
            const cleanup = () => {
                const a = document.getElementById('emailPrintArea');
                if (a) a.remove();
                window.removeEventListener('afterprint', cleanup);
                if (btn) { btn.disabled = false; btn.innerText = origText; }
            };
            window.addEventListener('afterprint', cleanup);

            // ממתינים שכל התמונות ייטענו לפני פתיחת חלון ההדפסה
            await Promise.all(waitImgs.map(i => i.complete ? Promise.resolve() : new Promise(r => { i.onload = r; i.onerror = r; setTimeout(r, 20000); })));
            if (btn) { btn.disabled = false; btn.innerText = origText; }
            try {
                window.print();
                if (noImgCount > 0) showToast(`שים לב: ${noImgCount} חשבוניות הודפסו ככותרת בלבד (בלי תמונה).`, "err");
            } catch (e) {
                cleanup();
                showToast("לא ניתן לפתוח את חלון ההדפסה.", "err");
            }
        };

        // הדפסת חשבוניות ההכנסה של החודש (מכל מקור - מייל או צילום) לרואה החשבון:
        // אותו מנגנון של הדפסת חשבוניות המייל - עמוד A4 לכל מסמך, כותרת עם לקוח, מספר, תאריך וסכום.
        window.exportIncomeToPDF = async function() {
            const emailInvs = monthlyIncome
                .slice()
                .sort((a, b) => String(a.invoiceDate || '').localeCompare(String(b.invoiceDate || '')));
            if (emailInvs.length === 0) {
                // הודעה בתוך הדף ולא alert - בחלק מהמכשירים alert באפליקציה מותקנת מציג דף לבן
                showToast("אין חשבוניות הכנסה בחודש זה.", "err");
                return;
            }
            const btn = document.getElementById('incomePdfBtn');
            const origText = btn ? btn.innerText : '';
            if (btn) btn.disabled = true;
            const monthKey = getSelectedInvoiceMonth();
            const monthNames = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
            const [yy, mm] = monthKey.split('-');
            const monthTitle = `חודש: ${monthNames[parseInt(mm)-1]} ${yy}`;

            const PAGE_W_MM = 180;        // רוחב התוכן בעמוד A4
            const SLICE_H_MM = 240;       // גובה מקטע תמונה בעמוד המשך
            const FIRST_SLICE_H_MM = 215; // המקטע הראשון קצר יותר - משאיר מקום לכותרת

            let area = document.getElementById('emailPrintArea');
            if (area) area.remove();
            area = document.createElement('div');
            area.id = 'emailPrintArea';

            const waitImgs = [];
            let noImgCount = 0;

            const loadOne = (url) => new Promise((resolve) => {
                const im = new Image();
                im.onload = () => resolve({ w: im.naturalWidth, h: im.naturalHeight });
                im.onerror = () => resolve(null);
                setTimeout(() => resolve(null), 20000);
                im.src = url;
            });

            for (let idx = 0; idx < emailInvs.length; idx++) {
                const inv = emailInvs[idx];
                if (btn) btn.innerText = `מכין להדפסה... ${idx + 1}/${emailInvs.length}`;
                const amt = Number(inv.amount) || 0;
                const isCredit = amt < 0;
                const dateTxt = inv.invoiceDate ? inv.invoiceDate.split('-').reverse().join('/') : '-';
                const headerHtml = `
                    <div style="text-align:center; border-bottom:2px solid #2c3e50; padding-bottom:4mm; margin-bottom:6mm; font-family:Arial, sans-serif;">
                        <div style="font-size:18pt; font-weight:bold;">חשבונית הכנסה - ${esc(incomeCustomerName(inv))}</div>
                        <div style="font-size:11pt; color:#555; margin-top:2mm;">
                            מספר: <b>${esc(inv.invoiceNumber || '-')}</b>
                            &nbsp;|&nbsp; תאריך: <b>${esc(dateTxt)}</b>
                            &nbsp;|&nbsp; סכום: <b style="${isCredit ? 'color:red;' : ''}">${amt.toFixed(2)} \u20AA${isCredit ? ' (זיכוי)' : ''}</b>
                        </div>
                        <div style="font-size:9pt; color:#999; margin-top:1mm;">${monthTitle} | חשבונית ${idx + 1} מתוך ${emailInvs.length}</div>
                    </div>`;

                const dims = inv.imageUrl ? await loadOne(inv.imageUrl) : null;

                if (!dims) {
                    noImgCount++;
                    const page = document.createElement('div');
                    page.className = 'email-print-page';
                    page.innerHTML = headerHtml + `<div style="padding:10mm; text-align:center; color:#888; border:1px dashed #bbb; font-family:Arial, sans-serif;">${inv.imageUrl ? 'לא הצלחתי לטעון את התמונה - אפשר לראות אותה בלחצן "תמונה" בטבלה.' : 'אין תמונה מצורפת לחשבונית זו.'}</div>`;
                    area.appendChild(page);
                    continue;
                }

                let imgW = PAGE_W_MM;
                let dispH = dims.h / dims.w * imgW;   // גובה התמונה במ"מ ברוחב העמוד
                // מסמך בגובה של עמוד אחד בערך: מכווצים מעט כדי שהכותרת והמסמך ייכנסו לאותו עמוד
                if (dispH > FIRST_SLICE_H_MM && dispH <= FIRST_SLICE_H_MM * 1.2) {
                    imgW = imgW * (FIRST_SLICE_H_MM / dispH);
                    dispH = FIRST_SLICE_H_MM;
                }
                let consumed = 0, sliceIdx = 0;
                while (consumed < dispH - 1) {
                    const isFirst = sliceIdx === 0;
                    const sliceH = Math.min(isFirst ? FIRST_SLICE_H_MM : SLICE_H_MM, dispH - consumed);
                    const page = document.createElement('div');
                    page.className = 'email-print-page';
                    if (isFirst) page.innerHTML = headerHtml;
                    const wrap = document.createElement('div');
                    wrap.className = 'email-print-slice';
                    wrap.style.cssText = `overflow:hidden; height:${sliceH}mm; text-align:center;`;
                    const img = document.createElement('img');
                    img.src = inv.imageUrl;
                    img.style.cssText = `width:${imgW}mm; height:auto; display:inline-block; margin-top:-${consumed}mm;`;
                    wrap.appendChild(img);
                    page.appendChild(wrap);
                    area.appendChild(page);
                    waitImgs.push(img);
                    consumed += sliceH;
                    sliceIdx++;
                }
            }

            document.body.appendChild(area);
            const cleanup = () => {
                const a = document.getElementById('emailPrintArea');
                if (a) a.remove();
                window.removeEventListener('afterprint', cleanup);
                if (btn) { btn.disabled = false; btn.innerText = origText; }
            };
            window.addEventListener('afterprint', cleanup);

            // ממתינים שכל התמונות ייטענו לפני פתיחת חלון ההדפסה
            await Promise.all(waitImgs.map(i => i.complete ? Promise.resolve() : new Promise(r => { i.onload = r; i.onerror = r; setTimeout(r, 20000); })));
            if (btn) { btn.disabled = false; btn.innerText = origText; }
            try {
                window.print();
                if (noImgCount > 0) showToast(`שים לב: ${noImgCount} חשבוניות הכנסה הודפסו ככותרת בלבד (בלי תמונה).`, "err");
            } catch (e) {
                cleanup();
                showToast("לא ניתן לפתוח את חלון ההדפסה.", "err");
            }
        };

        async function rasterMonthlyA4(template) {
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF('p', 'mm', 'a4');
            const imageWidth = pdf.internal.pageSize.getWidth() - 16;
            const maxHeight = pdf.internal.pageSize.getHeight() - 16;
            const newSection = (table, context, widths) => {
                if (!context || context.style.display === 'none') return null;
                const cols = document.createElement('colgroup');
                widths.forEach(w => { const col = document.createElement('col'); col.style.width = `${w}%`; cols.appendChild(col); });
                table.prepend(cols);
                table.style.tableLayout = 'fixed';
                table.querySelectorAll('th, td').forEach(cell => {
                    cell.style.textAlign = 'right';
                    cell.style.overflowWrap = 'anywhere';
                    cell.style.whiteSpace = 'normal';
                    cell.style.verticalAlign = 'top';
                });
                return { rows: [...table.tBodies[0].rows], footer: [...table.tFoot.rows].filter(r => r.style.display !== 'none') };
            };
            const expense = template.querySelector('[data-monthly-expense-table]');
            const income = template.querySelector('[data-monthly-income-section]');
            const expenses = newSection(expense, expense, [24, 21, 23, 32]);
            const earnings = newSection(income.querySelector('table'), income, [36, 22, 21, 21]);
            const tasks = [];
            for (const [part, section] of [['expenses', expenses], ['income', earnings]]) {
                if (!section) continue;
                section.rows.forEach((row, idx) => tasks.push({ part, row, tail: idx === section.rows.length - 1 ? section.footer : [] }));
                if (!section.rows.length && section.footer.length) tasks.push({ part, row: null, tail: section.footer });
            }
            const pages = [];
            function freshPage() {
                const copy = template.cloneNode(true);
                const expenseTable = copy.querySelector('[data-monthly-expense-table]');
                const incomeRegion = copy.querySelector('[data-monthly-income-section]');
                const incomeTable = incomeRegion.querySelector('table');
                for (const table of [expenseTable, incomeTable]) { table.tBodies[0].replaceChildren(); table.tFoot.replaceChildren(); }
                expenseTable.style.display = 'none';
                incomeRegion.style.display = 'none';
                const count = document.createElement('div');
                count.style.cssText = 'height:17px;line-height:17px;text-align:center;font-size:12px;color:#555;margin:0 0 7px';
                count.textContent = 'עמוד 00 מתוך 00';
                copy.querySelector('[data-monthly-paper-title]').after(count);
                document.body.appendChild(copy);
                const page = { copy, expenseTable, incomeTable, incomeRegion, count, entries: 0 };
                pages.push(page);
                return page;
            }
            const tryAdd = (page, task) => {
                const table = task.part === 'expenses' ? page.expenseTable : page.incomeTable;
                const region = task.part === 'expenses' ? page.expenseTable : page.incomeRegion;
                const showBefore = region.style.display;
                region.style.display = '';
                const row = task.row?.cloneNode(true);
                const tails = task.tail.map(r => r.cloneNode(true));
                if (row) table.tBodies[0].appendChild(row);
                table.tFoot.append(...tails);
                const box = page.copy.getBoundingClientRect();
                if (box.width > 0 && box.height * imageWidth / box.width <= maxHeight - 1) {
                    page.entries++;
                    return true;
                }
                row?.remove();
                tails.forEach(r => r.remove());
                region.style.display = showBefore;
                return false;
            };
            try {
                if (document.fonts?.ready) await document.fonts.ready;
                let page = freshPage();
                for (const task of tasks) {
                    if (tryAdd(page, task)) continue;
                    if (!page.entries) throw new Error('שורה אחת ארוכה מדי להדפסת A4. אפשר לנסות ייצוא לאקסל.');
                    if (pages.length >= 40) throw new Error('הדוח ארוך מדי להפקת PDF בדפדפן. אפשר לייצא לאקסל.');
                    page = freshPage();
                    if (!tryAdd(page, task)) throw new Error('שורה אחת ארוכה מדי להדפסת A4. אפשר לנסות ייצוא לאקסל.');
                }
                for (const [idx, p] of pages.entries()) {
                    p.count.textContent = `עמוד ${idx + 1} מתוך ${pages.length}`;
                    const canvas = await html2canvas(p.copy, { scale: 2, useCORS: true, logging: false });
                    if (!canvas?.width || !canvas.height) throw new Error('רנדור העמוד נכשל');
                    const height = canvas.height * imageWidth / canvas.width;
                    if (height > maxHeight) throw new Error('עמוד חורג מ־A4. אפשר לייצא לאקסל.');
                    if (idx) pdf.addPage();
                    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 8, 8, imageWidth, height);
                    p.copy.remove();
                }
                return pdf;
            } finally {
                pages.forEach(p => p.copy.remove());
            }
        }

        let monthlySourcePreviewOpen = false;
        function previewMonthlySourceExport(before, after, format) {
            return new Promise(resolve => {
                const d = document.createElement('dialog');
                d.id = 'monthlyInvoiceSourcePreview';
                d.dir = 'rtl';
                d.setAttribute('aria-labelledby', 'monthlyInvoiceSourcePreviewTitle');
                d.style.cssText = 'width:min(92vw,38rem);max-height:85vh;overflow:auto;border:1px solid #8d99a5;border-radius:12px;padding:16px;box-sizing:border-box;color:#17263a;background:white;font-size:1rem;line-height:1.55';
                const add = (tag, text, parent=d) => { const el=document.createElement(tag);el.textContent=text;parent.appendChild(el);return el; };
                const title=add('h2','תצוגה מקדימה: ייצוא לפי החשבוניות'); title.id='monthlyInvoiceSourcePreviewTitle';
                add('p',`חודש ${before.monthKey} · ${format}. רק אצל הספקים הבאים הסכום הידני לא ייספר. הוא יישאר שמור ויופיע בקובץ כהערה. חשבוניות חיצוניות יישארו גלויות ולא ייספרו.`);
                const list=add('ul','');
                for (const name of before.unresolvedMixed) {
                    const a=before.core.find(r=>r.name===name), b=after.core.find(r=>r.name===name);
                    add('li',`${name}: סכום ידני ${outputCurrency(outputCents(a.amount))} לא ייספר. לפי החשבוניות: ${outputCurrency(b.expenseCents-b.commissionCents)} ללא עמלה, ${outputCurrency(b.expenseCents)} כולל עמלה.`,list);
                }
                add('p',`סיכום הדוח המוצג כעת: ${outputCurrency(before.total-before.commission)} ללא עמלה, ${outputCurrency(before.total)} כולל עמלה.`);
                add('p',`סיכום הקובץ שיופק: ${outputCurrency(after.total-after.commission)} ללא עמלה, ${outputCurrency(after.total)} כולל עמלה.`);
                add('p','אם הקובץ חייב לכלול את הסכום הידני, בחר ביטול. לא יישמר שינוי ולא יופק קובץ.');
                const buttons=add('div','');buttons.style.cssText='display:flex;flex-wrap:wrap;gap:8px';
                const cancel=add('button','ביטול',buttons), ok=add('button',`הפק ${format} לפי החשבוניות`,buttons);
                cancel.type=ok.type='button'; cancel.style.cssText='background:#536579;width:auto';ok.style.width='auto';
                let accepted=false;
                cancel.onclick=()=>d.close();ok.onclick=()=>{accepted=true;d.close();};
                d.addEventListener('close',()=>{d.remove();resolve(accepted);},{once:true});
                document.body.appendChild(d);
                try {d.showModal();cancel.focus();} catch (_) {d.remove();resolve(false);}
            });
        }
        async function confirmMonthlySourceExport(before, format) {
            if (monthlySourcePreviewOpen) return null;
            monthlySourcePreviewOpen=true;
            try {
                const chosen=new Set(before.unresolvedMixed);
                const after=monthlyReportOutput(chosen);
                if (!after || after.unresolvedMixed.length) return null;
                const previewEpoch=monthlyOutputEpoch;
                const previewActivity=reportWriteState(before.monthKey).activity;
                if (!(await previewMonthlySourceExport(before,after,format))) return null;
                if (previewEpoch!==monthlyOutputEpoch || previewActivity!==reportWriteState(before.monthKey).activity ||
                    monthReportPreviewKey(finalMonthlyReportOutput())!==monthReportPreviewKey(before)) {
                    alert('הנתונים השתנו אחרי פתיחת התצוגה המקדימה. לא הופק קובץ; פתח את הייצוא מחדש.');
                    return null;
                }
                return { ...after, sourceExportLabel: {
                    basis: 'סכומי החשבוניות החליפו את הסכום הידני רק אצל הספקים שסומנו בהערות.',
                    prepared: 'הוכן ב־' + new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'long', timeZone: 'Asia/Jerusalem' }).format(new Date()) + ' (שעון ישראל)',
                    suffix: '-חשבוניות-לספקים-מסומנים'
                } };
            } finally { monthlySourcePreviewOpen=false; }
        }
        function monthReportPreviewKey(model) {
            if (!model) return '';
            return JSON.stringify([model.monthKey,model.unresolvedMixed,model.rows,model.total,model.commission]);
        }

        window.exportInvoicesToPDF = async function() {
            const checked = finalMonthlyReportOutput();
            if (!checked) return;
            const snapshot = checked.unresolvedMixed.length ? await confirmMonthlySourceExport(checked,'PDF') : checked;
            if (!snapshot) return;
            const { rows, total, commission, hasCommission, monthKey, income } = snapshot;
            if (rows.length === 0) { alert("אין נתונים לדוח לחודש זה."); return; }

            const source = document.getElementById('invoicesPdfContainer');
            const exportContainer = source.cloneNode(true);
            exportContainer.removeAttribute('id');
            exportContainer.dataset.monthlyPdfExport = '';
            exportContainer.setAttribute('aria-hidden', 'true');
            const cell = id => exportContainer.querySelector('#' + id);
            const [y, m] = monthKey.split('-');
            const monthNames = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
            cell('invoicesPdfMonthTitle').innerText = `חודש: ${monthNames[parseInt(m)-1]} ${y}`;

            const rowsHtml = rows.map(r => {
                const noAmount = r.amount === '' || r.amount === null || r.amount === undefined;
                const isCredit = !noAmount && Number(r.amount) < 0;
                return `
                    <tr>
                        <td style="border:1px solid #999; padding:7px; font-size:14px;">${esc(r.name)}</td>
                        <td style="border:1px solid #999; padding:7px; font-size:14px; ${isCredit ? 'color:red; font-weight:bold;' : ''}">${noAmount ? '' : '<bdi dir="ltr">' + esc(outputCurrency(outputCents(r.amount))) + '</bdi>' + (isCredit ? ' (זיכוי)' : '')}</td>
                        <td style="border:1px solid #999; padding:7px; font-size:14px;">${esc(reportOutputMethod(r))}</td>
                        <td style="border:1px solid #999; padding:7px; font-size:14px;">${esc(r.notes || '')}</td>
                    </tr>`;
            }).join('');

            cell('invoicesPdfTableBody').innerHTML = rowsHtml;
            cell('invoicesPdfTotalCell').innerText = outputCurrency(total);
            cell('invoicesPdfTotalLabel').innerText = hasCommission ? 'סה"כ ללא עמלה' : 'סה"כ לתשלום נטו';
            if (hasCommission) cell('invoicesPdfTotalCell').innerText = outputCurrency(total - commission);
            cell('invoicesPdfCommRow').style.display = hasCommission ? '' : 'none';
            cell('invoicesPdfTotalCommCell').innerText = outputCurrency(total);

            // אזור חשבוניות הכנסה בדוח ה-A4: סיכום נפרד, מוצג רק כשיש חשבוניות הכנסה בחודש
            const incSection = cell('invoicesPdfIncomeSection');
            if (income.length) {
                cell('invoicesPdfIncomeTableBody').innerHTML = income.map(inv => `
                    <tr>
                        <td style="border:1px solid #999; padding:7px; font-size:14px;">${esc(incomeCustomerName(inv))}</td>
                        <td style="border:1px solid #999; padding:7px; font-size:14px;">${esc(inv.invoiceNumber || '-')}</td>
                        <td style="border:1px solid #999; padding:7px; font-size:14px;">${inv.invoiceDate ? esc(inv.invoiceDate.split('-').reverse().join('/')) : ''}</td>
                        <td style="border:1px solid #999; padding:7px; font-size:14px;">${(Number(inv.amount) || 0).toFixed(2)} ₪</td>
                    </tr>`).join('');
                cell('invoicesPdfIncomeTotalCell').innerText =
                    income.reduce((s, i) => s + (Number(i.amount) || 0), 0).toFixed(2) + ' ₪';
                incSection.style.display = '';
            } else {
                incSection.style.display = 'none';
            }

            cell('invoicesPdfMonthTitle').dataset.monthlyPaperTitle = '';
            if (snapshot.sourceExportLabel) {
                const mark = document.createElement('div');
                mark.dataset.monthlySourceExportLabel = '';
                mark.style.cssText = 'margin:0 0 10px;padding:7px;border:1px solid #66788c;text-align:center;font-size:14px;background:#edf2f7;line-height:1.45';
                const basis = document.createElement('strong');
                basis.textContent = snapshot.sourceExportLabel.basis;
                const prepared = document.createElement('div');
                prepared.textContent = snapshot.sourceExportLabel.prepared;
                mark.append(basis,prepared);
                cell('invoicesPdfMonthTitle').after(mark);
            }
            cell('invoicesPdfTableBody').closest('table').dataset.monthlyExpenseTable = '';
            incSection.dataset.monthlyIncomeSection = '';
            exportContainer.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
            try {
                const pdf = await rasterMonthlyA4(exportContainer);
                const blob = pdf.output('blob');
                const blobUrl = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = `invoices-summary-${monthKey}${snapshot.sourceExportLabel?.suffix || ''}.pdf`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            } catch(err) {
                alert("שגיאה בהפקת ה-PDF: " + err.message);
            }
        };

        window.exportInvoicesToExcel = async function() {
            const checked = finalMonthlyReportOutput();
            if (!checked) return;
            const snapshot = checked.unresolvedMixed.length ? await confirmMonthlySourceExport(checked,'Excel') : checked;
            if (!snapshot) return;
            const { rows, total, commission, hasCommission, monthKey } = snapshot;
            if (rows.length === 0) {
                alert("אין נתונים לדוח לחודש זה לייצוא.");
                return;
            }

            const excelData = [
                ["", "שם הספק", "סכום לתשלום", "אמצעי תשלום", "הערות"]
            ];

            rows.forEach(r => {
                excelData.push([
                    "",
                    r.name,
                    (r.amount === '' || r.amount === null || r.amount === undefined) ? '' : (Number(r.amount) || 0),
                    reportOutputMethod(r),
                    r.notes || ''
                ]);
            });

            if (hasCommission) {
                excelData.push(["", "סה\"כ ללא עמלה", (total - commission) / 100, "", ""]);
                excelData.push(["", "סה\"כ כולל עמלה", total / 100, "", ""]);
            } else {
                excelData.push(["", "סה\"כ לתשלום נטו", total / 100, "", ""]);
            }

            if (snapshot.sourceExportLabel) excelData.unshift([snapshot.sourceExportLabel.basis],[snapshot.sourceExportLabel.prepared]);
            const ws = XLSX.utils.aoa_to_sheet(excelData);
            if (snapshot.sourceExportLabel) {
                ws['!merges'] = [0,1].map(r => ({ s: { r, c: 0 }, e: { r, c: 4 } }));
                ws['!cols'] = [{wch:3},{wch:23},{wch:17},{wch:28},{wch:44}];
            }
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "סיכום חודשי");

            const wbArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
            const blob = new Blob([wbArray], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            const blobUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = `ספקים_חודשי_${monthKey}${snapshot.sourceExportLabel?.suffix || ''}.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        };


        // ================= גרפים =================
        const HE_MONTHS_SHORT = ['ינו','פבר','מרץ','אפר','מאי','יונ','יול','אוג','ספט','אוק','נוב','דצמ'];
        function monthKeysBack(n, endKey) {
            const [y, m] = endKey.split('-').map(Number);
            const out = [];
            for (let i = n - 1; i >= 0; i--) {
                const d = new Date(y, m - 1 - i, 1);
                out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
            }
            return out;
        }
        const fmtMoney = v => Math.round(v).toLocaleString('he-IL');

        window.renderSpendCharts = async function() {
            const box = document.getElementById('spendChartsBox');
            box.innerHTML = '⏳ טוען...';
            try {
                const sel = getSelectedInvoiceMonth();
                const keys = monthKeysBack(6, sel);
                const snap = await getDocs(query(getInvoicesCollection(), where('monthKey', 'in', keys)));
                const byMonth = {}, bySup = {};
                keys.forEach(k => byMonth[k] = 0);
                snap.forEach(d => {
                    const x = d.data();
                    if (!x || x.docType === 'delivery_note' || x.docType === 'income' || isExternalPayment(x.paymentMethod)) return;   // תעודות משלוח, חשבוניות הכנסה וחשבוניות חיצוניות לא נספרות כהוצאה
                    const a = Number(x.amount) || 0;
                    byMonth[x.monthKey] = (byMonth[x.monthKey] || 0) + a;
                    if (x.monthKey === sel) bySup[x.supplier] = (bySup[x.supplier] || 0) + a;
                });
                const max = Math.max(1, ...keys.map(k => Math.abs(byMonth[k])));
                const cols = keys.map(k => {
                    const v = byMonth[k];
                    const h = Math.round(Math.abs(v) / max * 100);
                    return `<div class="ch-col"><div class="val">${fmtMoney(v)}</div><div class="bar ${v < 0 ? 'neg' : ''} ${k === sel ? 'cur' : ''}" style="height:${h}%"></div></div>`;
                }).join('');
                const labels = keys.map(k => `<span>${HE_MONTHS_SHORT[parseInt(k.split('-')[1]) - 1]}</span>`).join('');
                const prev = byMonth[keys[keys.length - 2]] || 0, cur = byMonth[sel] || 0;
                const diff = prev ? ((cur - prev) / Math.abs(prev) * 100) : null;
                const diffTxt = diff === null ? '' : `<div style="font-size:0.85em; margin-top:4px;">לעומת החודש הקודם: <b style="color:${diff > 0 ? '#c0392b' : '#1e8449'}">${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(1)}%</b></div>`;
                const sups = Object.entries(bySup).sort((a, b) => b[1] - a[1]).slice(0, 8);
                const supMax = Math.max(1, ...sups.map(e => Math.abs(e[1])));
                const supHtml = sups.length ? sups.map(([n, v]) =>
                    `<div class="ch-hrow"><div style="display:flex; justify-content:space-between;"><span>${esc(n)}</span><b>${fmtMoney(v)} ₪</b></div><div class="track"><div class="fill" style="width:${Math.round(Math.abs(v) / supMax * 100)}%"></div></div></div>`).join('')
                    : '<div style="color:#777; font-size:0.85em;">אין חשבוניות בחודש שנבחר.</div>';
                box.innerHTML = `<b>הוצאות לפי חודש (₪, נטו)</b><div class="ch-bars">${cols}</div><div class="ch-labels">${labels}</div>${diffTxt}
                    <div style="margin-top:12px;"><b>לפי ספק בחודש שנבחר</b></div>${supHtml}`;
            } catch (e) {
                box.innerHTML = '';
                alert('שגיאה בטעינת הגרפים: ' + (e && e.message ? e.message : ''));
            }
        };

        window.renderPriceTrend = async function() {
            const box = document.getElementById('priceTrendBox');
            const q = normalizeItemKey(document.getElementById('trendItemQuery').value || '');
            if (!q) { alert('הכנס שם פריט.'); return; }
            box.innerHTML = '⏳ טוען...';
            try {
                const found = [];
                for (const sup of suppliersList) {
                    const book = await loadPriceBook(sup);
                    Object.values(book).forEach(rec => {
                        if (rec.key && (rec.key.includes(q) || q.includes(rec.key)) && Array.isArray(rec.history) && rec.history.length) found.push({ sup, rec });
                    });
                }
                if (!found.length) { box.innerHTML = 'לא נמצאה היסטוריית מחירים לפריט הזה.'; return; }
                box.innerHTML = found.slice(0, 6).map(({ sup, rec }) => {
                    const pts = rec.history.slice(-10);
                    const ps = pts.map(p => p.p);
                    const lo = Math.min(...ps), hi = Math.max(...ps), span = (hi - lo) || 1;
                    const xy = pts.map((p, i) => `${pts.length === 1 ? 100 : 8 + i * (184 / (pts.length - 1))},${44 - (p.p - lo) / span * 36}`).join(' ');
                    const first = ps[0], last = ps[ps.length - 1];
                    const ch = first ? ((last - first) / first * 100) : 0;
                    return `<div class="ch-spark"><div style="display:flex; justify-content:space-between;"><span>${esc(rec.name || rec.key)} · ${esc(sup)}</span><b>${last.toFixed(2)} ₪</b></div>
                        <svg viewBox="0 0 200 50" style="width:100%; height:60px;"><polyline points="${xy}" fill="none" stroke="#8e44ad" stroke-width="2"/>${pts.map((p, i) => `<circle cx="${pts.length === 1 ? 100 : 8 + i * (184 / (pts.length - 1))}" cy="${44 - (p.p - lo) / span * 36}" r="2.5" fill="#8e44ad"/>`).join('')}</svg>
                        <div style="color:#555;">${esc(pts[0].d)} → ${esc(pts[pts.length - 1].d)} · <b style="color:${ch > 0 ? '#c0392b' : '#1e8449'}">${ch > 0 ? '▲' : ch < 0 ? '▼' : ''} ${Math.abs(ch).toFixed(1)}%</b></div></div>`;
                }).join('');
            } catch (e) {
                box.innerHTML = '';
                alert('שגיאה בטעינת המגמה: ' + (e && e.message ? e.message : ''));
            }
        };

        // ================= גיבוי בענן (Firestore) =================
        const BACKUP_KEEP = 10;              // כמה גיבויים שומרים (הישנים נמחקים)
        const BACKUP_CHUNK = 300000;         // גודל חתיכה במסמך (מסמך Firestore מוגבל ל-1MB)
        const AUTO_BACKUP_DAYS = 7;
        const BACKUP_SETTINGS_ALLOWED = id => id === 'recognition_examples' || id === 'customers_list' || id === 'suppliers_list' || id === 'supplier_aliases' || id === 'date_read_prefs' || id.startsWith('price_book_') || id.startsWith('report_edits');
        const backupDocId = ts => `backup_${ts}`;

        async function buildBackupPayload() {
            const [invSnap, setSnap] = await Promise.all([getDocs(getInvoicesCollection()), getDocs(getSettingsCollection())]);
            const invoices = []; invSnap.forEach(d => invoices.push(d.data()));
            const settings = {}; setSnap.forEach(d => { if (BACKUP_SETTINGS_ALLOWED(d.id)) settings[d.id] = d.data(); });   // בלי סיסמאות/הגדרות מנהל/גיבויים קודמים
            return { app: 'invoices', version: 1, exportedAt: new Date().toISOString(), restaurant: RESTAURANT_ID, invoices, settings };
        }

        async function writeOps(ops, perBatch) {
            for (let i = 0; i < ops.length; i += perBatch) {
                const batch = writeBatch(db);
                ops.slice(i, i + perBatch).forEach(([ref, data]) => batch.set(ref, data));
                await batch.commit();
            }
        }

        async function listCloudBackups() {
            const snap = await getDocs(query(getSettingsCollection(), where('type', '==', 'backup_meta')));
            const out = []; snap.forEach(d => out.push(d.data()));
            return out.sort((a, b) => b.ts - a.ts);
        }

        async function createCloudBackup(kind) {
            const payload = await buildBackupPayload();
            const text = JSON.stringify(payload);
            const ts = Date.now();
            const chunks = [];
            for (let i = 0; i < text.length;) {
                let end = Math.min(i + BACKUP_CHUNK, text.length);
                if (end < text.length) { const c = text.charCodeAt(end - 1); if (c >= 0xD800 && c <= 0xDBFF) end--; }   // לא חותכים באמצע אימוג'י
                chunks.push(text.slice(i, end)); i = end;
            }
            await writeOps(chunks.map((c, i) => [getSettingsDoc(`${backupDocId(ts)}_c${i}`), { type: 'backup_chunk', ts, idx: i, data: c }]), 10);
            // המסמך המתאר נכתב אחרון - אם הוא קיים, הגיבוי שלם
            await writeOps([[getSettingsDoc(`${backupDocId(ts)}_meta`), { type: 'backup_meta', ts, kind, invoices: payload.invoices.length, chunks: chunks.length, chars: text.length }]], 1);
            await pruneCloudBackups();
            return ts;
        }

        async function deleteCloudBackup(meta) {
            for (let i = 0; i < meta.chunks; i++) { try { await deleteDoc(getSettingsDoc(`${backupDocId(meta.ts)}_c${i}`)); } catch (e) { console.warn(e); } }
            await deleteDoc(getSettingsDoc(`${backupDocId(meta.ts)}_meta`));
        }

        async function pruneCloudBackups() {
            try {
                const all = await listCloudBackups();
                for (const m of all.slice(BACKUP_KEEP)) await deleteCloudBackup(m);
            } catch (e) { console.warn('ניקוי גיבויים ישנים נכשל:', e); }
        }

        async function loadCloudBackup(meta) {
            const parts = await Promise.all(Array.from({ length: meta.chunks }, (_, i) => getDoc(getSettingsDoc(`${backupDocId(meta.ts)}_c${i}`))));
            if (parts.some(p => !p.exists())) throw new Error('הגיבוי פגום (חסרות חתיכות).');
            return JSON.parse(parts.map(p => p.data().data).join(''));
        }

        async function askAdminPassword() {
            const raw = await appPrompt('פעולה רגישה - הקלד סיסמת מנהל:', '', { password: true });
            if (raw === null) return false;
            const r = await serverLogin(raw.trim());
            if (r !== 'ok') { loginMsg(r); return false; }
            window.__lastAdminPass = raw.trim();
            return true;
        }

        // שינוי סיסמת הכניסה: מאמתים את הסיסמה הנוכחית, מקבלים חדשה פעמיים ושומרים hash עם salt חדש
        window.changeAdminPassword = async function() {
            if (navigator.onLine === false) { alert('שינוי סיסמה דורש חיבור לאינטרנט.'); return; }
            try {
                if (!(await askAdminPassword())) return;
                const r1 = await appPrompt('הקלד סיסמה חדשה (לפחות 4 תווים):', '', { password: true });
                if (r1 === null) return;
                const np = r1.trim();
                if (np.length < 4) { alert('הסיסמה קצרה מדי - לפחות 4 תווים.'); return; }
                if (np === LEGACY_DEFAULT_PASSWORD) { alert('בחר סיסמה שונה מסיסמת ברירת המחדל.'); return; }
                const r2 = await appPrompt('הקלד את הסיסמה החדשה שוב לאישור:', '', { password: true });
                if (r2 === null) return;
                if (r2.trim() !== np) { alert('הסיסמאות לא תואמות. הסיסמה לא שונתה.'); return; }

                const lastPass = window.__lastAdminPass;
                if (!lastPass) { alert('שינוי הסיסמה נכשל - נסה שוב.'); return; }
                const rr = await serverLogin(lastPass, np);
                if (rr !== 'ok') { alert(rr === 'weak' ? 'בחר סיסמה אחרת (לפחות 4 תווים).' : 'שינוי הסיסמה נכשל - נסה שוב.'); return; }
                window.__lastAdminPass = null;
                showToast('✅ הסיסמה שונתה. השתמש בסיסמה החדשה בכניסה הבאה.');
            } catch (e) {
                console.warn('שינוי סיסמה נכשל:', e);
                alert('שינוי הסיסמה נכשל - נסה שוב.');
            }
        };

        const KIND_LABEL = { manual: 'ידני', auto: 'אוטומטי', 'pre-restore': 'לפני שחזור' };
        function renderBackupList(list) {
            const box = document.getElementById('backupList');
            const info = document.getElementById('backupInfo');
            if (info) info.textContent = list.length ? 'גיבוי אחרון: ' + new Date(list[0].ts).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : 'עוד לא בוצע גיבוי בענן.';
            if (!box) return;
            window.__backupList = list;
            box.innerHTML = list.map((m, i) => `
                <div style="border:1px solid #e3e6ea; border-radius:8px; padding:6px 8px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:0.85em;">
                    <div>${new Date(m.ts).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}<br><span style="color:#666;">${esc(KIND_LABEL[m.kind] || m.kind)} · ${m.invoices} מסמכים</span></div>
                    <button onclick="restoreCloudBackup(${i})" style="width:auto; margin-top:0; padding:6px 10px; background:#c0392b;">שחזר</button>
                </div>`).join('');
        }
        async function refreshBackupList() {
            try { const list = await listCloudBackups(); renderBackupList(list); return list; }
            catch (e) { console.warn('טעינת רשימת גיבויים נכשלה:', e); return []; }
        }

        window.cloudBackupNow = async function() {
            if (navigator.onLine === false) { alert('אין אינטרנט - אי אפשר לגבות לענן כרגע.'); return; }
            try {
                showToast('⏳ מגבה לענן...');
                await createCloudBackup('manual');
                await refreshBackupList();
                showToast('✅ הגיבוי נשמר בענן', 'ok');
            } catch (e) { alert('שגיאה בגיבוי לענן: ' + (e && e.message ? e.message : '')); }
        };

        window.exportBackup = async function() {
            try {
                showToast('⏳ מכין קובץ...');
                const payload = await buildBackupPayload();
                const name = `גיבוי_חשבוניות_${RESTAURANT_ID}_${new Date().toISOString().slice(0, 10)}.json`;
                const file = new File([JSON.stringify(payload)], name, { type: 'application/json' });
                if (navigator.canShare && navigator.canShare({ files: [file] })) {
                    await navigator.share({ files: [file], title: name });
                } else {
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(file); a.download = name;
                    document.body.appendChild(a); a.click(); a.remove();
                    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
                }
                showToast(`✅ הקובץ מוכן (${payload.invoices.length} מסמכים)`, 'ok');
            } catch (e) {
                if (e && e.name === 'AbortError') return;
                alert('שגיאה ביצירת הקובץ: ' + (e && e.message ? e.message : ''));
            }
        };

        // ---- שחזור ----
        async function restoreFromPayload(payload) {
            if (!payload || payload.app !== 'invoices' || !Array.isArray(payload.invoices) || typeof payload.settings !== 'object') { alert('הקובץ אינו גיבוי תקין של האפליקציה.'); return; }
            if (payload.restaurant && payload.restaurant !== RESTAURANT_ID) { alert(`הגיבוי שייך לעסק "${payload.restaurant}" ואתה מחובר לעסק "${RESTAURANT_ID}". השחזור נעצר.`); return; }
            if (navigator.onLine === false) { alert('שחזור דורש חיבור לאינטרנט.'); return; }
            const settingsIds = Object.keys(payload.settings).filter(BACKUP_SETTINGS_ALLOWED);
            const when = payload.exportedAt ? new Date(payload.exportedAt).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '';
            const first = await appConfirm(`שחזור מגיבוי מ-${when}\n${payload.invoices.length} מסמכים, ${settingsIds.length} הגדרות (ספקים/מחירון/דוחות).\n\n"שחזר חסרים בלבד" - מחזיר רק מה שנמחק, ולא נוגע במה שקיים.`, { ok: 'שחזר חסרים בלבד', cancel: 'אפשרויות נוספות' });
            let mode = 'missing';
            if (!first) {
                const second = await appConfirm('להחליף מסמכים קיימים באותם מזהים בגרסה מהגיבוי?\nשינויים שנעשו בהם אחרי הגיבוי יימחקו. מסמכים שלא בגיבוי לא יימחקו.\nלפני כן ייווצר גיבוי ביטחון אוטומטי.', { ok: 'החלף קיימים', cancel: 'ביטול' });
                if (!second) return;
                mode = 'overwrite';
            }
            if (!(await askAdminPassword())) return;
            try {
                showToast('⏳ משחזר...');
                if (mode === 'overwrite') await createCloudBackup('pre-restore');
                const [invSnap, setSnap] = await Promise.all([getDocs(getInvoicesCollection()), getDocs(getSettingsCollection())]);
                const haveInv = new Set(), haveSet = new Set();
                invSnap.forEach(d => haveInv.add(d.id)); setSnap.forEach(d => haveSet.add(d.id));
                const ops = []; let nInv = 0, nSet = 0;
                payload.invoices.forEach(inv => {
                    if (!inv || !inv.id) return;
                    if (mode === 'missing' && haveInv.has(inv.id)) return;
                    ops.push([doc(getInvoicesCollection(), inv.id), inv]); nInv++;
                });
                for (const id of settingsIds) {
                    let data = payload.settings[id];
                    if (id === 'customers_list' && mode === 'missing' && haveSet.has(id)) {
                        const cur = (await getDoc(getSettingsDoc(id))).data() || {};
                        data = { ...cur, customers: cleanCustomerNames([...(cur.customers || []), ...((data && data.customers) || [])]) };
                    } else if (id === 'suppliers_list' && mode === 'missing' && haveSet.has(id)) {
                        const cur = (await getDoc(getSettingsDoc(id))).data() || {};
                        data = { ...cur, suppliers: Array.from(new Set([...(cur.suppliers || []), ...((data && data.suppliers) || [])])) };
                    } else if (mode === 'missing' && haveSet.has(id)) continue;
                    ops.push([getSettingsDoc(id), data]); nSet++;
                }
                await writeOps(ops, 100);
                Object.keys(priceBookCache).forEach(k => delete priceBookCache[k]);
                loadInvoicesForMonth();
                await refreshBackupList();
                showToast(`✅ שוחזרו ${nInv} מסמכים ו-${nSet} הגדרות`, 'ok');
            } catch (e) { alert('שגיאה בשחזור: ' + (e && e.message ? e.message : '')); }
        }

        window.restoreCloudBackup = async function(i) {
            const meta = (window.__backupList || [])[i];
            if (!meta) return;
            try { showToast('⏳ טוען גיבוי...'); await restoreFromPayload(await loadCloudBackup(meta)); }
            catch (e) { alert('שגיאה בטעינת הגיבוי: ' + (e && e.message ? e.message : '')); }
        };
        window.restoreFromFile = async function(input) {
            const file = input.files && input.files[0];
            input.value = '';
            if (!file) return;
            let payload;
            try { payload = JSON.parse(await file.text()); } catch (e) { alert('הקובץ אינו JSON תקין.'); return; }
            await restoreFromPayload(payload);
        };

        // ---- גיבוי אוטומטי שבועי: רץ אחרי שהמנהל נכנס ----
        (function autoBackupWatcher() {
            let tries = 0;
            const t = setInterval(async () => {
                const mv = document.getElementById('mainView');
                if (++tries > 300) { clearInterval(t); return; }
                if (!mv || mv.classList.contains('hidden') || !RESTAURANT_ID) return;
                clearInterval(t);
                setTimeout(async () => {
                    const list = await refreshBackupList();
                    const last = list.length ? list[0].ts : 0;
                    if (navigator.onLine !== false && Date.now() - last > AUTO_BACKUP_DAYS * 86400000) {
                        try { await createCloudBackup('auto'); await refreshBackupList(); showToast('☁️ גיבוי שבועי אוטומטי נשמר'); }
                        catch (e) { console.warn('גיבוי אוטומטי נכשל:', e); }
                    }
                }, 6000);
            }, 2000);
        })();

        initRestaurantId();

