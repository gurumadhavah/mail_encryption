// Load the InboxSDK - using API version 2
InboxSDK.load(2, 'sdk_PBL_Proj_1_b2695036ad').then(function(sdk) {

  // 1. REGISTER COMPOSE VIEW HANDLER
  sdk.Compose.registerComposeViewHandler(function(composeView) {
    
    // Add AES Encrypt Button
    composeView.addButton({
      title: "MailEnc AES",
      iconUrl: chrome.runtime.getURL('img/lock.png'),
      onClick: function(event) {
        let key;
        do {
          key = prompt("Please enter your 16-character key:", "");
          if (key === null) return; // User cancelled
        } while (key.length !== 16);

        const temp = event.composeView.getHTMLContent();

        // Use CryptoJS to encrypt
        const encrypted = CryptoJS.AES.encrypt(temp, key).toString();

        const enc = "Encrypted with AES : \n" + encrypted;
        event.composeView.setBodyText(enc);
      },
    });

    // Add RSA Encrypt Button (Original was complex and insecure)
    composeView.addButton({
		    title: "KeyEnc RSA",
        iconUrl: chrome.runtime.getURL('img/key.png'),
        onClick: function(event) {
          // The original RSA implementation was hardcoded and not secure.
          // For a modern, secure version, you would use a library like OpenPGP.js
          // which was listed in your original manifest but not used in the action.js file.
          alert("RSA encryption is not implemented in this updated version.");
        },
		});
  });

  // 2. REGISTER MESSAGE VIEW HANDLER
  sdk.Conversations.registerMessageViewHandler(function(messageView) {
    
    // Add AES Decrypt Button
    messageView.addToolbarButton({
      section: sdk.Conversations.MessageViewToolbarSectionNames.MORE,
      title: "Mail Decrypt AES",
      iconUrl: chrome.runtime.getURL('img/lock.png'),
      onClick: function(event) {
        const bodyText = messageView.getBodyElement().textContent;
        
        // Find the encrypted text (assumes it starts after "Encrypted with AES : \n")
        const cipher = bodyText.substring(21).trim();

        let key;
        do {
          key = prompt("Please enter your 16-character key:", "");
          if (key === null) return; // User cancelled
        } while (key.length !== 16);

        try {
          // Use CryptoJS to decrypt
          const bytes = CryptoJS.AES.decrypt(cipher, key);
          const plaintxt = bytes.toString(CryptoJS.enc.Utf8);

          if (!plaintxt) {
            throw new Error("Invalid key or corrupted data.");
          }

          // Open a new window with the decrypted text
          const opened = window.open("");
          opened.document.write(`<html><head><title>Decrypted text</title></head><body>${plaintxt}</body></html>`);
        } catch (e) {
          alert("Decryption failed. Please check your key.");
          console.error("Decryption error:", e);
        }
      },
    });

    // Add RSA Decrypt Button
    messageView.addToolbarButton({
		    section: sdk.Conversations.MessageViewToolbarSectionNames.MORE,
        title: "Key Decrypt RSA",
        iconUrl: chrome.runtime.getURL('img/key.png'),
        onClick: function(event) {
          alert("RSA decryption is not implemented in this updated version.");
        },
		});
  });
});