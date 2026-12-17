(function () {
  'use strict';
  // The public company site only. Tags stay off until the visitor allows them.
  var tagChoiceKey = 'mr-software-tag-choice';
  var tagLoader = 'https://www.googletagmanager.com/gtm.js?id=GTM-NXM5QX56';
  function tagChoice() {
    try { return window.localStorage.getItem(tagChoiceKey); }
    catch (error) { return null; }
  }
  function rememberTagChoice(value) {
    try {
      window.localStorage.setItem(tagChoiceKey, value);
      return true;
    } catch (error) {
      return false;
    }
  }
  function loadTagManager() {
    if (location.hostname !== 'mrsoftware.dk' || tagChoice() !== 'allow') return;
    if (document.querySelector('script[src="' + tagLoader + '"]')) return;
    var loader = document.createElement('script');
    loader.async = true;
    loader.src = tagLoader;
    document.head.appendChild(loader);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    loadRedditPixel();
  }
  // Reddit Pixel waits for the same Allow choice. book-demo.js tracks Lead on a confirmed enquiry.
  function loadRedditPixel() {
    if (window.rdt) return;
    var rdt = window.rdt = function () {
      if (rdt.sendEvent) rdt.sendEvent.apply(rdt, arguments);
      else rdt.callQueue.push(arguments);
    };
    rdt.callQueue = [];
    var pixel = document.createElement('script');
    pixel.async = true;
    pixel.src = 'https://www.redditstatic.com/ads/pixel.js';
    document.head.appendChild(pixel);
    rdt('init', 'a2_k4yhrs33oafm');
    rdt('track', 'PageVisit');
  }
  if (location.hostname === 'mrsoftware.dk' && tagChoice() === 'allow') loadTagManager();
  var root = document.documentElement;
  root.classList.add('js');
  // Ink at rest is already in site.css. Hover, focus and the hint load after the
  // page so that sheet does not hold the hero image. The hint speaks the page's
  // language. Danish pages keep English folder names (/da/contact/), so they name
  // the page in Danish here; English pages use the folder name itself.
  if (root.getAttribute('data-mr-buttons') === 'kinds') {
    // Touch browsers can defer :active until release. Show the press without
    // changing the native tap, scroll, or keyboard behavior.
    var pressedButton;
    var pressedPointer;
    var clearPress = function (event) {
      if (!pressedButton || (event && 'pointerId' in event && event.pointerId !== pressedPointer)) return;
      pressedButton.removeAttribute('data-touch-pressed');
      pressedButton = null;
    };
    document.addEventListener('pointerdown', function (event) {
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      var button = event.target.closest('button, .button, [data-mr-button]');
      clearPress();
      if (!button || button.matches(':disabled, [aria-disabled="true"], [data-mr-button="plain"]') ||
          button.closest('[data-mr-delight~="press"]')) return;
      pressedButton = button;
      pressedPointer = event.pointerId;
      button.setAttribute('data-touch-pressed', '');
    }, { passive: true });
    document.addEventListener('pointerup', clearPress, { capture: true, passive: true });
    document.addEventListener('pointercancel', clearPress, { capture: true, passive: true });
    window.addEventListener('blur', clearPress);
    window.addEventListener('pagehide', clearPress);

    window.addEventListener('load', function () {
      var sheet = document.createElement('link');
      sheet.rel = 'stylesheet';
      sheet.href = '/css/whitelabel.css';
      document.head.appendChild(sheet);
      var delightSheet = document.createElement('link');
      delightSheet.rel = 'stylesheet';
      delightSheet.href = '/css/delight.css';
      document.head.appendChild(delightSheet);
    });
    var danishPageNames = {
      contact: 'Kontakt',
      stories: 'Historier',
      demo: 'Demo',
      operations: 'Drift',
      'roady-live': 'Roady-demo',
      mobility: 'Trafikatlas',
      integrations: 'Integrationer',
      products: 'Produkter',
      roadmap: 'Planer',
      research: 'Forskning',
      status: 'Systemstatus',
      'sikkerhed-og-dataprivatliv': 'Sikkerhed',
      'privacy-policy': 'Privatlivspolitik',
      'terms-of-service': 'Vilkår',
      'data-deletion': 'Sletning af data'
    };
    import('/js/whitelabel/hints.js').then(function (whitelabel) {
      whitelabel.installButtonHints(root.lang === 'da' ? { pageNames: danishPageNames } : {});
    }, function () {});
    import('/js/delight/index.js').then(function (delight) { delight.installDelight(); }, function () {});
  }

  function ready(run) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
  }

  ready(function () {
    var danish = document.documentElement.lang === 'da';
    var labels = window.MR_SOFTWARE_TRANSLATIONS || {};
    var translate = function (value) { return danish ? labels[value] || value : value; };
    var localizedAddress = function (value) { return danish && value.indexOf('/da/') !== 0 ? '/da' + value : value; };
    if (location.hostname === 'mrsoftware.dk' && tagChoice() !== 'allow' && tagChoice() !== 'necessary') {
      var region = document.createElement('div');
      region.className = 'tag-choice';
      region.setAttribute('role', 'region');
      region.setAttribute('aria-label', translate('Google tags'));
      var copy = document.createElement('p');
      var policy = document.createElement('a');
      policy.href = localizedAddress('/privacy-policy/');
      policy.textContent = translate('Privacy policy');
      copy.appendChild(document.createTextNode(translate('Google tags stay off until you allow them.') + ' '));
      copy.appendChild(policy);
      var actions = document.createElement('div');
      actions.className = 'tag-choice-actions';
      var fit = function () {
        if (!region.isConnected) return;
        document.documentElement.style.setProperty('--tag-choice-space', region.offsetHeight + 'px');
      };
      var choose = function (value, label, primary) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = primary ? 'button button-primary' : 'button button-secondary';
        button.textContent = translate(label);
        button.addEventListener('click', function () {
          if (!rememberTagChoice(value)) return;
          region.remove();
          window.removeEventListener('resize', fit);
          document.documentElement.style.removeProperty('--tag-choice-space');
          if (value === 'allow') loadTagManager();
        });
        return button;
      };
      actions.appendChild(choose('necessary', 'Only necessary', false));
      actions.appendChild(choose('allow', 'Allow', true));
      region.appendChild(copy);
      region.appendChild(actions);
      document.body.appendChild(region);
      fit();
      window.addEventListener('resize', fit);
    }
    // Make skip and section links move keyboard focus, not just the viewport.
    var focusDestination = function (target) {
      if (!target || typeof target.focus !== 'function') return false;
      if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      return document.activeElement === target;
    };
    var skipLink = document.querySelector('.skip-link[href="#main"]');
    if (skipLink) skipLink.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var main = document.getElementById('main');
      if (focusDestination(main) && location.hash === '#main') main.scrollIntoView();
    });

    // Re-apply the address fragment while the page settles: on slow devices
    // the browser restores the scroll before the layout has its final height,
    // so a deep link ends up stranded above its target — at the very top or
    // at a stale offset — once late fonts and media grow the page. Scroll the
    // target back up whenever it has drifted below where a fragment landing
    // would leave it, but never when it sits above that point: an upward
    // drift means a person or a script chose the position. Back and forward
    // restoration is precise, so never second-guess it.
    var fragmentTarget = location.hash && document.getElementById(location.hash.slice(1));
    if (fragmentTarget) {
      var navEntries = performance.getEntriesByType && performance.getEntriesByType('navigation');
      var navType = navEntries && navEntries.length ? navEntries[0].type : 'navigate';
      if (navType !== 'back_forward') {
        var reapplyFragment = function () {
          if (!fragmentTarget.isConnected) return;
          var drift = fragmentTarget.getBoundingClientRect().top;
          if (drift <= Math.max(2, window.innerHeight * 0.05)) return;
          fragmentTarget.scrollIntoView({ block: 'start', behavior: 'instant' });
        };
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(reapplyFragment);
        window.addEventListener('load', reapplyFragment);
        setTimeout(reapplyFragment, 600);
        setTimeout(reapplyFragment, 1800);
        setTimeout(reapplyFragment, 4000);
        if (window.ResizeObserver) {
          var fragmentObserver = new ResizeObserver(reapplyFragment);
          fragmentObserver.observe(document.body);
          setTimeout(function () { fragmentObserver.disconnect(); }, 15000);
        }
      }
    }

    var languageSwitch = document.querySelector('.language-switch');
    if (languageSwitch) {
      var languageAddress = languageSwitch.getAttribute('href');
      var keepSection = function () { languageSwitch.setAttribute('href', languageAddress + window.location.hash); };
      keepSection();
      window.addEventListener('hashchange', keepSection);
    }
    var header = document.querySelector('.site-header');
    var toggle = document.querySelector('.nav-toggle');
    var nav = document.querySelector('.nav');

    // Desktop menu: an item with pages under it opens a small list on hover or keyboard focus.
    // Matched on the address, so it works on every page's copy of the header.
    var stories = [['The offer', '/stories/the-offer/'], ['The job', '/stories/the-job/'], ['The shipment', '/stories/the-shipment/'], ['The choices', '/stories/the-choices/']];
    // The static footer is rendered from data/links.json, including without scripts.
    var useCases = Array.prototype.map.call(document.querySelectorAll('.site-footer [data-link-list-from="use-cases"] a'), function (link) {
      return [link.textContent, link.getAttribute('href')];
    });
    var menus = {
      '/#solutions': useCases,
      '/roadmap/': [['Reusable Boney modules', '/roadmap/#boney-modules']],
      '/stories/': stories,
      '/#stories': stories,
      '/sikkerhed-og-dataprivatliv/': [['Security and data privacy', '/sikkerhed-og-dataprivatliv/'], ['How we validate', '/sikkerhed-og-dataprivatliv/saadan-validerer-vi-os-selv/'], ['System status', '/status/']]
    };
    if (nav) {
      Array.prototype.forEach.call(nav.querySelectorAll(':scope > a:not(.button)'), function (link) {
        link.setAttribute('data-label', link.textContent);
        var url = new URL(link.getAttribute('href'), window.location.href);
        // A page inside a section, such as one demo or one story, marks that section's menu item.
        if (!link.hasAttribute('aria-current') && !url.hash && url.pathname !== location.pathname && !/^\/(da\/)?$/.test(url.pathname) && location.pathname.indexOf(url.pathname) === 0) link.setAttribute('aria-current', 'true');
        var items = menus[(danish ? url.pathname.replace(/^\/da(?=\/)/, '') : url.pathname) + url.hash];
        if (!items || !items.length) return;
        var group = document.createElement('div');
        group.className = 'nav-group';
        link.parentNode.insertBefore(group, link);
        group.appendChild(link);
        var list = document.createElement('ul');
        list.className = 'nav-sub';
        list.setAttribute('aria-label', link.textContent);
        items.forEach(function (item) {
          var entry = document.createElement('li');
          var sub = document.createElement('a');
          sub.href = localizedAddress(item[1]);
          sub.textContent = translate(item[0]);
          if (sub.pathname === location.pathname && !sub.hash) sub.setAttribute('aria-current', 'page');
          entry.appendChild(sub);
          list.appendChild(entry);
        });
        group.appendChild(list);
        group.addEventListener('keydown', function (event) {
          if (event.key !== 'Escape' || nav.classList.contains('open')) return;
          group.classList.add('is-closed');
          link.focus();
        });
        group.addEventListener('focusout', function (event) { if (!group.contains(event.relatedTarget)) group.classList.remove('is-closed'); });
        group.addEventListener('mouseleave', function () { group.classList.remove('is-closed'); });
      });
    }

    // Mobile menu: opens as a full panel, keeps focus inside the header, closes on Escape, link or resize.
    if (header && toggle && nav) {
      var desktopMenu = window.matchMedia('(min-width: 861px)');
      var others = Array.prototype.filter.call(document.body.children, function (node) {
        return node !== header && node.tagName !== 'SCRIPT';
      });
      // The logo and language switch are outside the mobile menu's focus loop too.
      var headerExtras = header.querySelectorAll('.brand, .language-switch');
      var isOpen = function () { return nav.classList.contains('open'); };
      var setOpen = function (open) {
        nav.classList.toggle('open', open);
        nav.inert = !open && !desktopMenu.matches;
        document.body.classList.toggle('menu-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? toggle.dataset.labelClose : toggle.dataset.labelOpen);
        others.forEach(function (node) { node.inert = open; });
        headerExtras.forEach(function (node) { node.inert = open; });
      };
      nav.inert = !desktopMenu.matches;
      toggle.addEventListener('click', function () { setOpen(!isOpen()); });
      nav.addEventListener('click', function (event) {
        var link = event.target.closest('a[href]');
        if (!link || !isOpen() || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        var url = new URL(link.href);
        var samePage = url.origin === location.origin && url.pathname === location.pathname && url.search === location.search;
        var hadMenuFocus = nav.contains(document.activeElement);
        setOpen(false);
        var destination = samePage && url.hash && document.getElementById(url.hash.slice(1));
        if (destination) {
          focusDestination(destination);
          if (location.hash === url.hash) destination.scrollIntoView();
        } else if (hadMenuFocus) {
          toggle.focus({ preventScroll: true });
        }
      });
      document.addEventListener('keydown', function (event) {
        if (!isOpen()) return;
        if (event.key === 'Escape') {
          setOpen(false);
          toggle.focus();
          return;
        }
        if (event.key !== 'Tab') return;
        var stops = [toggle].concat(Array.prototype.filter.call(nav.querySelectorAll('a'), function (link) { return link.offsetParent !== null; }));
        var first = stops[0];
        var last = stops[stops.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        else if (stops.indexOf(document.activeElement) === -1) { event.preventDefault(); first.focus(); }
      });
      desktopMenu.addEventListener('change', function () {
        var active = document.activeElement;
        setOpen(false);
        if (!desktopMenu.matches && nav.contains(active)) toggle.focus({ preventScroll: true });
        else if (desktopMenu.matches && active === toggle) {
          var firstLink = nav.querySelector('a[href]');
          if (firstLink) firstLink.focus({ preventScroll: true });
        }
      });
    }

    // Header gains a hairline and blur once the page has scrolled.
    if (header) {
      var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    var observable = 'IntersectionObserver' in window;

    // Every public page can offer a demo. The four product pages keep their own booking link.
    var demoProduct = /^\/(?:da\/)?products\/(tradey|shippy|roady)\/$/.exec(location.pathname);
    var productFeatures = demoProduct && document.querySelector('main #product-features');
    var demoTarget = productFeatures || document.querySelector('main');
    if (demoTarget) {
      import('/js/feature-demo-cta.js').then(function (demo) {
        return demo.installFeatureDemo(demoTarget, productFeatures ? demoProduct[1] : '', translate);
      }).catch(function () {});
    }

    // Load the homepage gallery as the visitor approaches the story links.
    var storyPosters = document.querySelector('[data-story-posters]');
    if (storyPosters) {
      var storyCarousel = storyPosters.closest('[data-story-carousel]');
      var loadStoryCarousel = function () {
        import('/js/story-carousel.js').catch(function () {
          // Keep the static story links and give back the space held for the gallery.
          storyCarousel.dataset.carouselStatic = '';
        });
      };
      if (observable) {
        var storyObserver = new IntersectionObserver(function (entries) {
          if (!entries[0].isIntersecting) return;
          storyObserver.disconnect();
          loadStoryCarousel();
        }, { rootMargin: '320px 0px' });
        storyObserver.observe(storyCarousel);
      } else {
        loadStoryCarousel();
      }
    }

    // A section can appear in the main menu and in the page's section links.
    var sectionLinks = new Map();
    document.querySelectorAll('.nav a[href]:not(.button), .section-nav a[href], .product-section-links a[href]').forEach(function (link) {
      var url = new URL(link.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
      var section = document.getElementById(url.hash.slice(1));
      if (!section) return;
      if (!sectionLinks.has(section)) sectionLinks.set(section, []);
      sectionLinks.get(section).push(link);
    });
    if (sectionLinks.size && observable) {
      var visibleSections = new Set();
      var updateCurrentSection = function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) visibleSections.add(entry.target);
          else visibleSections.delete(entry.target);
        });
        var active = Array.from(sectionLinks.keys()).find(function (section) { return visibleSections.has(section); });
        sectionLinks.forEach(function (links, section) {
          links.forEach(function (link) {
            if (section === active) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
          });
        });
      };
      var current;
      var observeSections = function () {
        if (current) current.disconnect();
        visibleSections.clear();
        // IntersectionObserver's percentages are based on width, even vertically.
        var height = document.documentElement.clientHeight;
        var top = Math.round(height * .25);
        var bottom = Math.round(height * .65);
        current = new IntersectionObserver(updateCurrentSection, { rootMargin: '-' + top + 'px 0px -' + bottom + 'px 0px' });
        sectionLinks.forEach(function (_, section) { current.observe(section); });
      };
      observeSections();
      window.addEventListener('resize', observeSections);
    }

    // Reveal content once as it enters the viewport. The CSS only hides it when motion is allowed.
    var reveals = document.querySelectorAll('[data-reveal]');
    if (observable) {
      var reveal = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          reveal.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px' });
      reveals.forEach(function (node) { reveal.observe(node); });
    } else {
      reveals.forEach(function (node) { node.classList.add('is-visible'); });
    }

    document.querySelectorAll('.year').forEach(function (node) {
      node.textContent = String(new Date().getFullYear());
    });
  });
})();

// Product switcher (tabs) and spotlight cards.
(function () {
  'use strict';
  function ready(run) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
  }
  ready(function () {
    document.querySelectorAll('[role="tablist"]').forEach(function (list) {
      var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
      function select(tab, focus) {
        tabs.forEach(function (other) {
          var on = other === tab;
          other.setAttribute('aria-selected', String(on));
          other.tabIndex = on ? 0 : -1;
          document.getElementById(other.getAttribute('aria-controls')).hidden = !on;
        });
        if (focus) tab.focus();
      }
      list.addEventListener('click', function (event) {
        var tab = event.target.closest('[role="tab"]');
        if (tab) select(tab, false);
      });
      list.addEventListener('keydown', function (event) {
        var index = tabs.indexOf(document.activeElement);
        if (index === -1) return;
        var next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(tabs[(next + tabs.length) % tabs.length], true);
      });
    });

    // Ticker: hovering or focusing a system type pauses the strip and shows what it covers, with a link onward.
    document.querySelectorAll('.ticker-wrap').forEach(function (wrap) {
      var detail = wrap.querySelector('.ticker-detail');
      if (!detail) return;
      var active = null;
      function show(link) {
        if (active) active.classList.remove('is-active');
        active = link;
        link.classList.add('is-active');
        detail.querySelector('b').textContent = link.textContent;
        detail.querySelector('p').textContent = link.getAttribute('data-detail');
        var box = wrap.getBoundingClientRect();
        var item = link.getBoundingClientRect();
        var half = Math.min(150, (window.innerWidth - 32) / 2);
        var x = Math.max(16 + half, Math.min(window.innerWidth - 16 - half, item.left + item.width / 2));
        detail.style.setProperty('--x', (x - box.left) + 'px');
        detail.classList.remove('is-above');
        detail.hidden = false;
        var panel = detail.getBoundingClientRect();
        // Keep the link reachable when the shorter hero leaves the strip near the viewport's bottom.
        detail.classList.toggle('is-above', panel.bottom > window.innerHeight - 16 && box.top >= panel.height + 16);
      }
      function hide() {
        if (active) active.classList.remove('is-active');
        active = null;
        detail.hidden = true;
      }
      wrap.querySelectorAll('.ticker a[data-detail]').forEach(function (link) {
        link.addEventListener('mouseenter', function () { show(link); });
        link.addEventListener('focus', function () { show(link); });
      });
      wrap.addEventListener('mouseleave', function () {
        var focused = document.activeElement;
        if (!wrap.contains(focused)) hide();
        else if (!detail.hidden && focused.matches('.ticker a[data-detail]')) show(focused);
      });
      wrap.addEventListener('focusout', function (event) {
        if (wrap.contains(event.relatedTarget) || detail.hidden) return;
        var hovered = wrap.querySelector('.ticker a[data-detail]:hover');
        if (hovered) show(hovered);
        else if (!wrap.matches(':hover')) hide();
      });
      wrap.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        if (active && detail.contains(document.activeElement)) active.focus();
        hide();
      });
    });

    if (window.matchMedia('(hover: hover)').matches) {
      document.querySelectorAll('.spot').forEach(function (card) {
        card.addEventListener('pointermove', function (event) {
          var box = card.getBoundingClientRect();
          card.style.setProperty('--mx', (event.clientX - box.left) + 'px');
          card.style.setProperty('--my', (event.clientY - box.top) + 'px');
        });
      });
    }
  });
})();
