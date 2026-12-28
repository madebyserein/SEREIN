/* Tiny boot watchdog — runs even if the 3D bundle never downloads */
    (function(){
      var root = document.documentElement;
      root.classList.add('js-boot');
      window.__sereinBootTimer = setTimeout(function(){
        if(document.body && document.body.classList.contains('world-ready')) return;
        if(window.__sereinWorldBuilt && typeof window.__sereinDismissLoader === 'function'){
          window.__sereinDismissLoader();
          return;
        }
        window.__sereinForceStatic = true;
        if(typeof window.__sereinEnterStatic === 'function'){
          window.__sereinEnterStatic('timeout');
          return;
        }
        root.classList.add('static-mode', 'boot-failsafe');
        if(document.body){ document.body.classList.add('world-ready', 'static-mode'); }
        var l = document.getElementById('loader');
        if(l){ l.classList.add('is-done'); l.setAttribute('aria-hidden', 'true'); }
        var b = document.getElementById('fallback-banner');
        if(b){ b.hidden = false; }
      }, 6000);
    })();
