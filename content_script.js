// ===============================
// MailEnc – Gmail Encryption (AES + RSA)
// Manifest V3 Compatible – No InboxSDK
// ===============================

// Requires CryptoJS (crypto.js) loaded before this script via manifest

(async () => {

  // -------------------------
  // 1. Wait until Gmail UI loads
  // -------------------------
  await waitForGmailToLoad();

  function waitForGmailToLoad() {
    return new Promise(resolve => {
      const check = () => {
        if (document.querySelector('div[role="main"]')) {
          resolve();
        } else {
          requestAnimationFrame(check);
        }
      };
      check();
    });
  }

  function wait(ms){ return new Promise(res => setTimeout(res, ms)); }

  // -------------------------
  // 2. Gmail Compose Selector (Updated for 2025 Gmail UI)
  // -------------------------
  const composeSelector =
    'div[aria-label="Message Body"][g_editable="true"],' +
    'div[aria-label="Message Body"][contenteditable="true"],' +
    'div[role="textbox"][aria-label="Message Body"]';


  // Track handled composes
  const seenComposes = new WeakSet();

  // Detect compose windows via MutationObserver
  const observer = new MutationObserver(handleMutations);
  observer.observe(document.body, { childList: true, subtree: true });

  function handleMutations(mutationList) {
    mutationList.forEach(m => {
      m.addedNodes.forEach(node => {
        if (!(node instanceof HTMLElement)) return;
        const bodies = node.querySelectorAll?.(composeSelector);
        if (!bodies) return;
        bodies.forEach(body => attachToolbar(body));
      });
    });

    // Also attach for existing boxes
    document.querySelectorAll(composeSelector).forEach(b => attachToolbar(b));
  }


  // -----------------------------------------
  // 3. Attach Custom Encryption Toolbar
  // -----------------------------------------
  function attachToolbar(bodyEl) {
    const dialog = bodyEl.closest('[role="dialog"]') || bodyEl.closest('.nH') || bodyEl.parentElement;
    if (!dialog || seenComposes.has(dialog)) return;

    seenComposes.add(dialog);

    const toolbar = document.createElement('div');
    toolbar.style.display = 'flex';
    toolbar.style.gap = '8px';
    toolbar.style.margin = '6px 0 10px 0';
    toolbar.style.alignItems = 'center';
    toolbar.style.padding = '6px 4px';
    toolbar.style.background = '#f5f5f5';
    toolbar.style.borderRadius = '6px';
    toolbar.style.border = '1px solid #ddd';

    const btnAESencrypt = makeButton('AES Encrypt');
    const btnAESdecrypt = makeButton('AES Decrypt');
    const btnGenRSA = makeButton('Generate RSA Keys');
    const btnExportPriv = makeButton('Export Private Key');
    const btnImportPriv = makeButton('Import Private Key');
    const btnRSAencrypt = makeButton('RSA Encrypt (Wrap)');
    const btnRSAdecrypt = makeButton('RSA Decrypt (Unwrap)');

    toolbar.append(
      btnAESencrypt, btnAESdecrypt,
      btnRSAencrypt, btnRSAdecrypt,
      btnGenRSA, btnExportPriv, btnImportPriv
    );

    // Insert toolbar above the message body
    const parent = bodyEl.parentElement;
    parent.parentElement.insertBefore(toolbar, parent);

    // ------------------------------------------------
    // AES Encrypt
    // ------------------------------------------------
    btnAESencrypt.onclick = async () => {
      const html = bodyEl.innerHTML;
      const key = prompt('Enter a 16/24/32-char AES key:');
      if (!key) return;
      if (![16, 24, 32].includes(key.length)) return alert('Invalid key length.');

      const cipher = CryptoJS.AES.encrypt(html, key).toString();
      bodyEl.innerText = "MAILENC-AES\n" + cipher;
      alert("AES Encryption Done.");
    };

    // ------------------------------------------------
    // AES Decrypt
    // ------------------------------------------------
    btnAESdecrypt.onclick = async () => {
      const key = prompt('Enter AES key:');
      if (!key) return;
      const text = bodyEl.innerText.trim();

      if (!text.startsWith("MAILENC-AES"))
        return alert("Not an AES encrypted body!");

      const cipher = text.replace("MAILENC-AES", "").trim();
      try {
        const bytes = CryptoJS.AES.decrypt(cipher, key);
        const plain = bytes.toString(CryptoJS.enc.Utf8);
        if (!plain) throw new Error();
        bodyEl.innerHTML = plain;
        alert("AES Decryption Done.");
      } catch {
        alert("AES decryption failed. Wrong key?");
      }
    };

    // ------------------------------------------------
    // RSA Key Generation
    // ------------------------------------------------
    btnGenRSA.onclick = async () => {
      if (!confirm("Generate RSA 2048-bit key pair?")) return;

      const pair = await crypto.subtle.generateKey(
        {
          name: "RSA-OAEP",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
        true,
        ["encrypt", "decrypt"]
      );

      const priv = await exportKey(pair.privateKey, "pkcs8");
      await chrome.storage.local.set({ MAILENC_PRIVATE_KEY: priv });

      const pub = await exportKey(pair.publicKey, "spki");
      download(pub, "mailenc_public_key.pem");

      alert("RSA key pair created.\nPublic key downloaded.\nPrivate key saved.");
    };

    // ------------------------------------------------
    // Export Private Key
    // ------------------------------------------------
    btnExportPriv.onclick = async () => {
      const { MAILENC_PRIVATE_KEY } = await chrome.storage.local.get("MAILENC_PRIVATE_KEY");
      if (!MAILENC_PRIVATE_KEY) return alert("No stored private key.");
      download(MAILENC_PRIVATE_KEY, "mailenc_private_key.pem");
    };

    // ------------------------------------------------
    // Import Private Key
    // ------------------------------------------------
    btnImportPriv.onclick = async () => {
      const pem = prompt("Paste your PRIVATE KEY (PEM):");
      if (!pem) return;

      const key = await importPrivateKey(pem); // Validate
      const exp = await exportKey(key, "pkcs8");

      await chrome.storage.local.set({ MAILENC_PRIVATE_KEY: exp });
      alert("Private key imported & saved.");
    };

    // ------------------------------------------------
    // RSA Encrypt (wrap AES key + AES encrypt message)
    // ------------------------------------------------
    btnRSAencrypt.onclick = async () => {
      const pubPem = prompt("Paste recipient PUBLIC KEY (PEM):");
      if (!pubPem) return;

      const publicKey = await importPublicKey(pubPem);

      // Generate AES key (32 bytes)
      const aesKey = new Uint8Array(32);
      crypto.getRandomValues(aesKey);
      const aesHex = bytesToHex(aesKey);

      const html = bodyEl.innerHTML;
      const cipherAES = CryptoJS.AES.encrypt(html, aesHex).toString();

      const wrappedAES = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, aesKey);
      const wrappedB64 = btoa(String.fromCharCode(...new Uint8Array(wrappedAES)));

      const envelope = {
        scheme: "MAILENC-RSA+AES",
        wrappedKey: wrappedB64,
        ciphertext: cipherAES,
      };

      bodyEl.innerText = JSON.stringify(envelope, null, 2);
      alert("RSA encryption done.");
    };

    // ------------------------------------------------
    // RSA Decrypt (unwrap AES key + AES decrypt)
    // ------------------------------------------------
    btnRSAdecrypt.onclick = async () => {
      const { MAILENC_PRIVATE_KEY } = await chrome.storage.local.get("MAILENC_PRIVATE_KEY");
      if (!MAILENC_PRIVATE_KEY) return alert("Import your private key first!");

      let env;
      try {
        env = JSON.parse(bodyEl.innerText.trim());
      } catch {
        return alert("Invalid MAILENC-RSA+AES block.");
      }

      if (env.scheme !== "MAILENC-RSA+AES")
        return alert("Not an RSA+AES encrypted body.");

      const privateKey = await importPrivateKey(MAILENC_PRIVATE_KEY);

      const wrapped = Uint8Array.from(atob(env.wrappedKey), c => c.charCodeAt(0));
      const aesKeyBuf = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, privateKey, wrapped);

      const aesHex = bytesToHex(new Uint8Array(aesKeyBuf));

      const bytes = CryptoJS.AES.decrypt(env.ciphertext, aesHex);
      const plain = bytes.toString(CryptoJS.enc.Utf8);

      if (!plain) return alert("AES decrypt failed.");

      bodyEl.innerHTML = plain;
      alert("RSA decryption completed.");
    };

  } // END attachToolbar



  // -------------------------
  // Helper Functions
  // -------------------------
  function makeButton(txt) {
    const b = document.createElement("button");
    b.innerText = txt;
    b.style.padding = "4px 6px";
    b.style.fontSize = "11px";
    b.style.border = "1px solid #ddd";
    b.style.borderRadius = "5px";
    b.style.cursor = "pointer";
    b.style.background = "#fff";
    return b;
  }

  function download(text, filename) {
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  function bytesToHex(bytes) {
    return [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
  }

  function pemToArrayBuffer(pem) {
    const b64 = pem.replace(/-----(BEGIN|END)[^-]+-----/g, "").replace(/\s+/g, "");
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async function exportKey(key, type) {
    const buf = await crypto.subtle.exportKey(type, key);
    const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
    const label = type === "spki" ? "PUBLIC KEY" : "PRIVATE KEY";
    return `-----BEGIN ${label}-----\n${b64.match(/.{1,64}/g).join("\n")}\n-----END ${label}-----`;
  }

  async function importPublicKey(pem) {
    return await crypto.subtle.importKey(
      "spki",
      pemToArrayBuffer(pem),
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    );
  }

  async function importPrivateKey(pem) {
    return await crypto.subtle.importKey(
      "pkcs8",
      pemToArrayBuffer(pem),
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"]
    );
  }

})();
