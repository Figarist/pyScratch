/* pyScratch — Scratch 3.0 style editor layout controller.
 *
 * Owns purely presentational wiring: menu-bar dropdowns, Code / Costumes / Sounds tabs,
 * block category column + Extension Library modal + palette flyout, stage size toggle,
 * sprite list cards and the sprite info pane. Business logic stays in app.js.
 */
(function (global) {
  'use strict';

  if (typeof document === 'undefined') return;

  // ---------------------------------------------------------------------------
  // Layout-only strings (existing UI strings keep using js/i18n.js via data-i18n)
  // ---------------------------------------------------------------------------
  const L = {
    uk: {
      tab_code: 'Код',
      tab_costumes: 'Образи',
      tab_sounds: 'Звуки',
      menu_file: 'Файл',
      menu_lang: 'Мова',
      menu_templates: 'Навчальні шаблони',
      cat_motion: 'Рух',
      cat_looks: 'Вигляд',
      cat_sound: 'Звук',
      cat_events: 'Події',
      cat_control: 'Керування',
      cat_sensing: 'Датчики',
      cat_operators: 'Оператори',
      cat_variables: 'Змінні',
      cat_myblocks: 'Мої блоки',
      cat_pen: 'Олівець',
      cat_music: 'Музика',
      cat_text2speech: 'Озвучення',
      cat_translate: 'Переклад',
      cat_videoSensing: 'Відео',
      cat_makeymakey: 'Makey Makey',
      cat_wedo2: 'WeDo 2.0',
      cat_microbit: 'micro:bit',
      cat_ev3: 'EV3',
      cat_boost: 'BOOST',
      cat_gdxfor: 'Go Direct',
      add_extension: 'Додати розширення',
      ext_modal_title: 'Бібліотека розширень',
      ext_close: 'Закрити',
      ext_added: 'Додано',
      ext_in_project: 'У проєкті',
      ext_remove: 'Прибрати з панелі',
      ext_desc_pen: 'Малювання ліній, фігур і штампів спрайтами на сцені.',
      ext_desc_music: 'Гра на барабанах, нотах, інструментах і керування темпом.',
      ext_desc_text2speech: 'Синтез мовлення різними голосами та мовами.',
      ext_desc_translate: 'Переклад тексту іншими мовами у Scratch 3.0.',
      ext_desc_videoSensing: 'Реакція на рух із вебкамери та прозорість відеошару.',
      ext_desc_makeymakey: 'Події клавіш і послідовностей для плати Makey Makey.',
      ext_desc_wedo2: 'Мотори, датчики відстані й нахилу LEGO WeDo 2.0 (BLE).',
      ext_desc_microbit: 'Кнопки, LED-матриця 5×5, жести й піни micro:bit (BLE).',
      ext_desc_ev3: 'Мотори, датчики дотику, світла й відстані LEGO EV3.',
      ext_desc_boost: 'Мотори, датчик кольору та нахилу LEGO BOOST (BLE).',
      ext_desc_gdxfor: 'Сила натискання, прискорення, обертання й падіння Go Direct.',
      categories: 'Категорії блоків',
      stage: 'Сцена',
      stage_backdrops_count: 'Тла',
      sprite: 'Спрайт',
      show: 'Показати',
      size: 'Розмір',
      direction: 'Напрям',
      run: 'Запустити (Ctrl+Enter)',
      stop: 'Стоп',
      stage_small: 'Мала сцена',
      stage_large: 'Велика сцена',
      stage_fullscreen: 'Повноекранний режим (Esc — вихід)',
      stage_fullscreen_exit: 'Вийти з повноекранного режиму (Esc)',
      tele_x_aria: 'Координата X спрайта',
      tele_y_aria: 'Координата Y спрайта',
      tele_size_aria: 'Розмір спрайта у відсотках',
      tele_dir_aria: 'Напрям спрайта в градусах',
      add_sprite: 'Додати спрайт',
      sprite_show: 'Показати спрайт',
      sprite_hide: 'Сховати спрайт',
      sprite_name: 'Назва спрайта',
      sprites_list: 'Спрайти',
      links: 'Посилання',
      editor_sections: 'Розділи редактора',
      code_editor: 'Редактор Python-коду'
    },
    en: {
      tab_code: 'Code',
      tab_costumes: 'Costumes',
      tab_sounds: 'Sounds',
      menu_file: 'File',
      menu_lang: 'Language',
      menu_templates: 'Templates',
      cat_motion: 'Motion',
      cat_looks: 'Looks',
      cat_sound: 'Sound',
      cat_events: 'Events',
      cat_control: 'Control',
      cat_sensing: 'Sensing',
      cat_operators: 'Operators',
      cat_variables: 'Variables',
      cat_myblocks: 'My Blocks',
      cat_pen: 'Pen',
      cat_music: 'Music',
      cat_text2speech: 'Text to Speech',
      cat_translate: 'Translate',
      cat_videoSensing: 'Video Sensing',
      cat_makeymakey: 'Makey Makey',
      cat_wedo2: 'WeDo 2.0',
      cat_microbit: 'micro:bit',
      cat_ev3: 'EV3',
      cat_boost: 'BOOST',
      cat_gdxfor: 'Go Direct',
      add_extension: 'Add Extension',
      ext_modal_title: 'Choose an Extension',
      ext_close: 'Close',
      ext_added: 'Added',
      ext_in_project: 'In project',
      ext_remove: 'Remove from rail',
      ext_desc_pen: 'Draw lines, shapes, and sprite stamps on the stage.',
      ext_desc_music: 'Play drums, MIDI notes, instruments, and control tempo.',
      ext_desc_text2speech: 'Speak text aloud with selectable voices and languages.',
      ext_desc_translate: 'Translate text into other languages in Scratch 3.0.',
      ext_desc_videoSensing: 'Sense webcam motion and adjust video transparency.',
      ext_desc_makeymakey: 'Key press and sequence combos for Makey Makey.',
      ext_desc_wedo2: 'Control LEGO WeDo 2.0 motors, distance, and tilt (BLE).',
      ext_desc_microbit: 'Buttons, 5x5 LED matrix, gestures, and pins for micro:bit.',
      ext_desc_ev3: 'Motors, touch, brightness, and distance sensors for LEGO EV3.',
      ext_desc_boost: 'Motors, color, and tilt sensors for LEGO BOOST (BLE).',
      ext_desc_gdxfor: 'Force, acceleration, spin, and free-fall for Go Direct.',
      categories: 'Block categories',
      stage: 'Stage',
      stage_backdrops_count: 'Backdrops',
      sprite: 'Sprite',
      show: 'Show',
      size: 'Size',
      direction: 'Direction',
      run: 'Run (Ctrl+Enter)',
      stop: 'Stop',
      stage_small: 'Small stage',
      stage_large: 'Large stage',
      stage_fullscreen: 'Full screen (Esc to exit)',
      stage_fullscreen_exit: 'Exit full screen (Esc)',
      tele_x_aria: 'Sprite X position',
      tele_y_aria: 'Sprite Y position',
      tele_size_aria: 'Sprite size in percent',
      tele_dir_aria: 'Sprite direction in degrees',
      add_sprite: 'Add sprite',
      sprite_show: 'Show sprite',
      sprite_hide: 'Hide sprite',
      sprite_name: 'Sprite name',
      sprites_list: 'Sprites',
      links: 'Links',
      editor_sections: 'Editor sections',
      code_editor: 'Python code editor'
    },
    pl: {
      tab_code: 'Kod',
      tab_costumes: 'Kostiumy',
      tab_sounds: 'Dźwięki',
      menu_file: 'Plik',
      menu_lang: 'Język',
      menu_templates: 'Szablony',
      cat_motion: 'Ruch',
      cat_looks: 'Wygląd',
      cat_sound: 'Dźwięk',
      cat_events: 'Zdarzenia',
      cat_control: 'Kontrola',
      cat_sensing: 'Czujniki',
      cat_operators: 'Wyrażenia',
      cat_variables: 'Zmienne',
      cat_myblocks: 'Moje bloki',
      cat_pen: 'Pióro',
      cat_music: 'Muzyka',
      cat_text2speech: 'Tekst na mowę',
      cat_translate: 'Tłumacz',
      cat_videoSensing: 'Wideo',
      cat_makeymakey: 'Makey Makey',
      cat_wedo2: 'WeDo 2.0',
      cat_microbit: 'micro:bit',
      cat_ev3: 'EV3',
      cat_boost: 'BOOST',
      cat_gdxfor: 'Go Direct',
      add_extension: 'Dodaj rozszerzenie',
      ext_modal_title: 'Wybierz rozszerzenie',
      ext_close: 'Zamknij',
      ext_added: 'Dodano',
      ext_in_project: 'W projekcie',
      ext_remove: 'Usuń z paska',
      ext_desc_pen: 'Rysowanie linii, kształtów i stempli duszków na scenie.',
      ext_desc_music: 'Gra na bębnach, nutach MIDI, instrumentach i zmiana tempa.',
      ext_desc_text2speech: 'Synteza mowy z wyborem głosu i języka.',
      ext_desc_translate: 'Tłumaczenie tekstu na inne języki w Scratch 3.0.',
      ext_desc_videoSensing: 'Wykrywanie ruchu z kamery i przezroczystość obrazu.',
      ext_desc_makeymakey: 'Zdarzenia klawiszy i sekwencji dla Makey Makey.',
      ext_desc_wedo2: 'Silniki, czujnik odległości i przechyłu LEGO WeDo 2.0.',
      ext_desc_microbit: 'Przyciski, matryca LED 5x5, gesty i piny micro:bit.',
      ext_desc_ev3: 'Silniki oraz czujniki dotyku, światła i odległości LEGO EV3.',
      ext_desc_boost: 'Silniki, czujnik koloru i przechyłu LEGO BOOST.',
      ext_desc_gdxfor: 'Siła, przyspieszenie, obrót i spadek swobodny Go Direct.',
      categories: 'Kategorie bloków',
      stage: 'Scena',
      stage_backdrops_count: 'Tła',
      sprite: 'Duszek',
      show: 'Pokaż',
      size: 'Rozmiar',
      direction: 'Kierunek',
      run: 'Uruchom (Ctrl+Enter)',
      stop: 'Zatrzymaj',
      stage_small: 'Mała scena',
      stage_large: 'Duża scena',
      stage_fullscreen: 'Pełny ekran (Esc — wyjście)',
      stage_fullscreen_exit: 'Wyjdź z pełnego ekranu (Esc)',
      tele_x_aria: 'Współrzędna X duszka',
      tele_y_aria: 'Współrzędna Y duszka',
      tele_size_aria: 'Rozmiar duszka w procentach',
      tele_dir_aria: 'Kierunek duszka w stopniach',
      add_sprite: 'Dodaj duszka',
      sprite_show: 'Pokaż duszka',
      sprite_hide: 'Ukryj duszka',
      sprite_name: 'Nazwa duszka',
      sprites_list: 'Duszki',
      links: 'Linki',
      editor_sections: 'Sekcje edytora',
      code_editor: 'Edytor kodu Python'
    },
    ru: {
      tab_code: 'Код',
      tab_costumes: 'Костюмы',
      tab_sounds: 'Звуки',
      menu_file: 'Файл',
      menu_lang: 'Язык',
      menu_templates: 'Учебные шаблоны',
      cat_motion: 'Движение',
      cat_looks: 'Внешность',
      cat_sound: 'Звук',
      cat_events: 'События',
      cat_control: 'Управление',
      cat_sensing: 'Сенсоры',
      cat_operators: 'Операторы',
      cat_variables: 'Переменные',
      cat_myblocks: 'Мои блоки',
      cat_pen: 'Перо',
      cat_music: 'Музыка',
      cat_text2speech: 'Озвучка',
      cat_translate: 'Перевод',
      cat_videoSensing: 'Видео',
      cat_makeymakey: 'Makey Makey',
      cat_wedo2: 'WeDo 2.0',
      cat_microbit: 'micro:bit',
      cat_ev3: 'EV3',
      cat_boost: 'BOOST',
      cat_gdxfor: 'Go Direct',
      add_extension: 'Добавить расширение',
      ext_modal_title: 'Библиотека расширений',
      ext_close: 'Закрыть',
      ext_added: 'Добавлено',
      ext_in_project: 'В проекте',
      ext_remove: 'Убрать с панели',
      ext_desc_pen: 'Рисование линий, фигур и штампов спрайтами на сцене.',
      ext_desc_music: 'Барабаны, MIDI-ноты, инструменты и управление темпом.',
      ext_desc_text2speech: 'Синтез речи разными голосами и на разных языках.',
      ext_desc_translate: 'Перевод текста на другие языки в Scratch 3.0.',
      ext_desc_videoSensing: 'Реакция на движение с веб-камеры и прозрачность видео.',
      ext_desc_makeymakey: 'Нажатия клавиш и комбинации для платы Makey Makey.',
      ext_desc_wedo2: 'Моторы, датчики расстояния и наклона LEGO WeDo 2.0.',
      ext_desc_microbit: 'Кнопки, LED-матрица 5x5, жесты и пины micro:bit.',
      ext_desc_ev3: 'Моторы, датчики касания, света и расстояния LEGO EV3.',
      ext_desc_boost: 'Моторы, датчик цвета и наклона LEGO BOOST.',
      ext_desc_gdxfor: 'Сила, ускорение, вращение и падение Go Direct.',
      categories: 'Категории блоков',
      stage: 'Сцена',
      stage_backdrops_count: 'Фоны',
      sprite: 'Спрайт',
      show: 'Показать',
      size: 'Размер',
      direction: 'Направление',
      run: 'Запустить (Ctrl+Enter)',
      stop: 'Стоп',
      stage_small: 'Маленькая сцена',
      stage_large: 'Большая сцена',
      stage_fullscreen: 'Полноэкранный режим (Esc — выход)',
      stage_fullscreen_exit: 'Выйти из полноэкранного режима (Esc)',
      tele_x_aria: 'Координата X спрайта',
      tele_y_aria: 'Координата Y спрайта',
      tele_size_aria: 'Размер спрайта в процентах',
      tele_dir_aria: 'Направление спрайта в градусах',
      add_sprite: 'Добавить спрайт',
      sprite_show: 'Показать спрайт',
      sprite_hide: 'Скрыть спрайт',
      sprite_name: 'Имя спрайта',
      sprites_list: 'Спрайты',
      links: 'Ссылки',
      editor_sections: 'Разделы редактора',
      code_editor: 'Редактор Python-кода'
    },
    ko: {
      tab_code: '코드',
      tab_costumes: '모양',
      tab_sounds: '소리',
      menu_file: '파일',
      menu_lang: '언어',
      menu_templates: '예제 템플릿',
      cat_motion: '동작',
      cat_looks: '형태',
      cat_sound: '소리',
      cat_events: '이벤트',
      cat_control: '제어',
      cat_sensing: '감지',
      cat_operators: '연산',
      cat_variables: '변수',
      cat_myblocks: '나만의 블록',
      cat_pen: '펜',
      cat_music: '음악',
      cat_text2speech: '텍스트 음성',
      cat_translate: '번역',
      cat_videoSensing: '비디오 감지',
      cat_makeymakey: 'Makey Makey',
      cat_wedo2: 'WeDo 2.0',
      cat_microbit: 'micro:bit',
      cat_ev3: 'EV3',
      cat_boost: 'BOOST',
      cat_gdxfor: 'Go Direct',
      add_extension: '확장 기능 추가하기',
      ext_modal_title: '확장 기능 고르기',
      ext_close: '닫기',
      ext_added: '추가됨',
      ext_in_project: '프로젝트에 사용됨',
      ext_remove: '목록에서 제거',
      ext_desc_pen: '스프라이트로 무대에 선, 도형, 도장을 그립니다.',
      ext_desc_music: '드럼, 음표, 악기 연주와 빠르기를 제어합니다.',
      ext_desc_text2speech: '다양한 목소리와 언어로 텍스트를 읽어 줍니다.',
      ext_desc_translate: 'Scratch 3.0에서 텍스트를 다른 언어로 번역합니다.',
      ext_desc_videoSensing: '웹캠 움직임을 감지하고 비디오 투명도를 조절합니다.',
      ext_desc_makeymakey: 'Makey Makey 키 입력과 시퀀스 이벤트를 감지합니다.',
      ext_desc_wedo2: 'LEGO WeDo 2.0 모터, 거리 및 기울기 센서 제어.',
      ext_desc_microbit: 'micro:bit 버튼, 5x5 LED 행렬, 제스처 및 핀 제어.',
      ext_desc_ev3: 'LEGO EV3 모터, 터치, 밝기 및 거리 센서 제어.',
      ext_desc_boost: 'LEGO BOOST 모터, 색상 및 기울기 센서 제어.',
      ext_desc_gdxfor: 'Go Direct 힘, 가속도, 회전 및 자유 낙하 감지.',
      categories: '블록 카테고리',
      stage: '무대',
      stage_backdrops_count: '배경',
      sprite: '스프라이트',
      show: '보이기',
      size: '크기',
      direction: '방향',
      run: '실행 (Ctrl+Enter)',
      stop: '정지',
      stage_small: '작은 무대',
      stage_large: '큰 무대',
      stage_fullscreen: '전체 화면 (Esc로 종료)',
      stage_fullscreen_exit: '전체 화면 종료 (Esc)',
      tele_x_aria: '스프라이트 X 좌표',
      tele_y_aria: '스프라이트 Y 좌표',
      tele_size_aria: '스프라이트 크기(%)',
      tele_dir_aria: '스프라이트 방향(도)',
      add_sprite: '스프라이트 추가',
      sprite_show: '스프라이트 보이기',
      sprite_hide: '스프라이트 숨기기',
      sprite_name: '스프라이트 이름',
      sprites_list: '스프라이트 목록',
      links: '링크',
      editor_sections: '에디터 섹션',
      code_editor: 'Python 코드 에디터'
    }
  };

  function currentLang() {
    const l = String(document.documentElement.lang || 'uk').toLowerCase().slice(0, 2);
    return L[l] ? l : 'uk';
  }

  function t(key) {
    const table = L[currentLang()];
    if (table[key] != null) return table[key];
    return L.uk[key] != null ? L.uk[key] : key;
  }

  function $(id) {
    return document.getElementById(id);
  }

  function applyL10n() {
    document.querySelectorAll('[data-l10n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-l10n'));
    });
    document.querySelectorAll('[data-l10n-aria]').forEach((el) => {
      el.setAttribute('aria-label', t(el.getAttribute('data-l10n-aria')));
    });
    document.querySelectorAll('[data-l10n-title]').forEach((el) => {
      el.setAttribute('title', t(el.getAttribute('data-l10n-title')));
    });
    const nameInput = $('sprite-info-name');
    if (nameInput && nameInput.dataset.isStage === '1') nameInput.value = t('stage');
    document.querySelectorAll('.stage-card .sprite-name').forEach((el) => {
      el.textContent = t('stage');
    });
    if (extModalEl && !extModalEl.classList.contains('hidden')) {
      renderExtensionModal();
    }
  }

  // ---------------------------------------------------------------------------
  // Menu bar dropdowns
  // ---------------------------------------------------------------------------
  const menus = Array.from(document.querySelectorAll('.menu'));

  function setMenuOpen(menu, open) {
    const trigger = menu.querySelector('.menu-trigger');
    menu.classList.toggle('open', open);
    if (trigger) trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function closeMenus(except) {
    menus.forEach((m) => {
      if (m !== except) setMenuOpen(m, false);
    });
  }

  function menuItems(menu) {
    return Array.from(menu.querySelectorAll('.menu-list button, .menu-list a'));
  }

  menus.forEach((menu) => {
    const trigger = menu.querySelector('.menu-trigger');
    if (!trigger) return;
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !menu.classList.contains('open');
      closeMenus(menu);
      setMenuOpen(menu, willOpen);
    });
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        closeMenus(menu);
        setMenuOpen(menu, true);
        const items = menuItems(menu);
        if (items[0]) items[0].focus();
      }
    });
    menu.addEventListener('keydown', (e) => {
      if (!menu.classList.contains('open')) return;
      const items = menuItems(menu);
      const i = items.indexOf(document.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(menu, false);
        trigger.focus();
      } else if (e.key === 'ArrowDown' && i >= 0) {
        e.preventDefault();
        items[(i + 1) % items.length].focus();
      } else if (e.key === 'ArrowUp' && i >= 0) {
        e.preventDefault();
        items[(i - 1 + items.length) % items.length].focus();
      }
    });
    const list = menu.querySelector('.menu-list');
    if (list) {
      list.addEventListener('click', () => {
        setTimeout(() => setMenuOpen(menu, false), 0);
      });
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('.menu')) closeMenus(null);
  });

  // ---------------------------------------------------------------------------
  // Left area tabs: Code / Costumes / Sounds / Blocks / Inspector / API docs
  // ---------------------------------------------------------------------------
  const tabButtons = Array.from(document.querySelectorAll('.editor-tab[data-tab]'));
  const PANES = {
    code: 'pane-code',
    costumes: 'pane-assets',
    sounds: 'pane-assets',
    blocks: 'pane-blocks',
    inspector: 'pane-inspector',
    docs: 'pane-docs'
  };
  let activeTab = 'code';

  function showTab(name) {
    if (!PANES[name]) name = 'code';
    activeTab = name;
    const activePane = PANES[name];
    Object.keys(PANES).forEach((k) => {
      const pane = $(PANES[k]);
      if (pane) pane.classList.toggle('hidden', PANES[k] !== activePane);
    });
    const assetsPane = $('pane-assets');
    if (assetsPane && (name === 'costumes' || name === 'sounds')) assetsPane.setAttribute('data-mode', name);
    tabButtons.forEach((b) => {
      const on = b.getAttribute('data-tab') === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    document.dispatchEvent(new CustomEvent('pyscratch:tab', { detail: { tab: name } }));
  }

  tabButtons.forEach((btn, i) => {
    btn.addEventListener('click', () => showTab(btn.getAttribute('data-tab')));
    btn.addEventListener('keydown', (e) => {
      let next = -1;
      if (e.key === 'ArrowRight') next = (i + 1) % tabButtons.length;
      else if (e.key === 'ArrowLeft') next = (i - 1 + tabButtons.length) % tabButtons.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabButtons.length - 1;
      if (next >= 0) {
        e.preventDefault();
        tabButtons[next].focus();
        showTab(tabButtons[next].getAttribute('data-tab'));
      }
    });
  });

  // Anything that inserts code / jumps to a line lives outside the Code tab: reveal the editor first
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target.closest
        ? e.target.closest('[data-insert-code], [data-doc-insert], #view-blocks .scratch-block, #view-blocks .scratch-hat, #view-blocks .cblock-top')
        : null;
      if (el && activeTab !== 'code') showTab('code');
    },
    true
  );

  // ---------------------------------------------------------------------------
  // Block category column + Extension Library (+) modal + palette flyout
  // ---------------------------------------------------------------------------
  const EXTENSION_IDS = [
    'pen', 'music', 'text2speech', 'translate', 'videoSensing',
    'makeymakey', 'wedo2', 'microbit', 'ev3', 'boost', 'gdxfor'
  ];
  const EXTENSION_META = {
    pen:          { color: 'var(--sc-pen)',          icon: '<path d="M16.5 3.5l4 4L8 20H4v-4L16.5 3.5z"/><path d="M13.5 6.5l4 4"/>' },
    music:        { color: 'var(--sc-music)',        icon: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>' },
    text2speech:  { color: 'var(--sc-text2speech)',  icon: '<path d="M4 5h16a2 2 0 012 2v8a2 2 0 01-2 2H9l-5 4v-4H4a2 2 0 01-2-2V7a2 2 0 012-2z"/><path d="M9 10h6M9 13h4"/>' },
    translate:    { color: 'var(--sc-translate)',    icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>' },
    videoSensing: { color: 'var(--sc-videoSensing)', icon: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>' },
    makeymakey:   { color: 'var(--sc-makeymakey)',   icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 9v6M6 12h6M15.5 11.5h.01M18 13.5h.01"/>' },
    wedo2:        { color: 'var(--sc-wedo2)',        icon: '<rect x="4" y="7" width="16" height="10" rx="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><path d="M8 7V5M16 7V5"/>' },
    microbit:     { color: 'var(--sc-microbit)',     icon: '<rect x="3" y="6" width="18" height="12" rx="4"/><circle cx="7.5" cy="12" r="1.5"/><circle cx="16.5" cy="12" r="1.5"/><path d="M11 10h2v4h-2z"/>' },
    ev3:          { color: 'var(--sc-ev3)',          icon: '<rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="6" width="8" height="5" rx="1"/><circle cx="12" cy="15.5" r="2"/>' },
    boost:        { color: 'var(--sc-boost)',        icon: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 6V4h3v2M13 6V4h3v2"/><circle cx="12" cy="12" r="2.5"/>' },
    gdxfor:       { color: 'var(--sc-gdxfor)',       icon: '<path d="M12 3v18M7 8l5-5 5 5M7 16l5 5 5-5"/><circle cx="12" cy="12" r="2.5"/>' }
  };

  const categoryButtons = Array.from(document.querySelectorAll('.category-item[data-category]'));
  const flyoutGroups = Array.from(document.querySelectorAll('.flyout-group[data-group]'));
  const userAddedExtensions = new Set();
  const projectExtensions = new Set();
  let activeCategory = categoryButtons.length ? categoryButtons[0].getAttribute('data-category') : 'motion';
  let extModalEl = null;

  function isExtensionVisible(id) {
    return userAddedExtensions.has(id) || projectExtensions.has(id);
  }

  function showCategory(name) {
    activeCategory = name;
    categoryButtons.forEach((b) => {
      const on = b.getAttribute('data-category') === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    flyoutGroups.forEach((g) => {
      g.classList.toggle('hidden', g.getAttribute('data-group') !== name);
    });
    const flyout = $('quick-palette');
    if (flyout) flyout.scrollTop = 0;
  }

  function refreshExtensionRail() {
    categoryButtons.forEach((b) => {
      const cat = b.getAttribute('data-category');
      if (b.getAttribute('data-extension') !== 'true') return;
      const visible = isExtensionVisible(cat);
      b.classList.toggle('ext-hidden', !visible);
      b.classList.toggle('ext-in-project', projectExtensions.has(cat));
      const existingRm = b.querySelector('.ext-remove-badge');
      if (visible && !projectExtensions.has(cat)) {
        if (!existingRm && typeof document.createElement === 'function') {
          const rm = document.createElement('span');
          rm.className = 'ext-remove-badge';
          rm.setAttribute('role', 'button');
          rm.setAttribute('tabindex', '0');
          rm.setAttribute('data-remove-ext', cat);
          rm.setAttribute('title', t('ext_remove'));
          rm.setAttribute('aria-label', t('ext_remove'));
          rm.textContent = '×';
          b.appendChild(rm);
        } else if (existingRm) {
          existingRm.setAttribute('title', t('ext_remove'));
          existingRm.setAttribute('aria-label', t('ext_remove'));
        }
      } else if (existingRm && existingRm.parentNode) {
        existingRm.parentNode.removeChild(existingRm);
      }
    });
    if (EXTENSION_IDS.includes(activeCategory) && !isExtensionVisible(activeCategory)) {
      showCategory('motion');
    }
  }

  function addExtension(id) {
    if (!EXTENSION_IDS.includes(id)) return;
    userAddedExtensions.add(id);
    refreshExtensionRail();
    closeExtensionModal();
    showCategory(id);
  }

  function removeExtension(id) {
    userAddedExtensions.delete(id);
    refreshExtensionRail();
    if (extModalEl && !extModalEl.classList.contains('hidden')) {
      renderExtensionModal();
    }
  }

  function syncExtensions(extIds) {
    projectExtensions.clear();
    if (Array.isArray(extIds)) {
      for (const id of extIds) {
        if (EXTENSION_IDS.includes(id)) projectExtensions.add(id);
      }
    }
    refreshExtensionRail();
    if (extModalEl && !extModalEl.classList.contains('hidden')) {
      renderExtensionModal();
    }
  }

  function ensureExtensionModal() {
    if (extModalEl) return extModalEl;
    if (typeof document.createElement !== 'function' || !document.body || typeof document.body.appendChild !== 'function') {
      return null;
    }
    const backdrop = document.createElement('div');
    backdrop.id = 'ext-modal';
    backdrop.className = 'ext-modal-backdrop hidden';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'ext-modal-title');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeExtensionModal();
    });
    document.body.appendChild(backdrop);
    extModalEl = backdrop;
    return extModalEl;
  }

  function renderExtensionModal() {
    const modal = ensureExtensionModal();
    if (!modal) return;
    modal.textContent = '';

    const dialog = document.createElement('div');
    dialog.className = 'ext-modal-dialog';

    const header = document.createElement('div');
    header.className = 'ext-modal-header';
    const title = document.createElement('h2');
    title.id = 'ext-modal-title';
    title.textContent = t('ext_modal_title');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ext-modal-close';
    closeBtn.setAttribute('aria-label', t('ext_close'));
    closeBtn.setAttribute('title', t('ext_close'));
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeExtensionModal);
    header.appendChild(title);
    header.appendChild(closeBtn);

    const grid = document.createElement('div');
    grid.className = 'ext-modal-grid';

    EXTENSION_IDS.forEach((id) => {
      const meta = EXTENSION_META[id];
      const inProject = projectExtensions.has(id);
      const added = isExtensionVisible(id);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ext-card' + (added ? ' is-added' : '');
      card.setAttribute('data-ext-card', id);

      const banner = document.createElement('div');
      banner.className = 'ext-card-banner';
      banner.style.background = meta.color;
      banner.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${meta.icon}</svg>`;

      if (added) {
        const badge = document.createElement('span');
        badge.className = 'ext-card-badge' + (inProject ? ' in-project' : '');
        badge.textContent = inProject ? t('ext_in_project') : t('ext_added');
        banner.appendChild(badge);
      }

      const body = document.createElement('div');
      body.className = 'ext-card-body';
      const nameEl = document.createElement('div');
      nameEl.className = 'ext-card-name';
      nameEl.textContent = t('cat_' + id);
      const descEl = document.createElement('div');
      descEl.className = 'ext-card-desc';
      descEl.textContent = t('ext_desc_' + id);
      body.appendChild(nameEl);
      body.appendChild(descEl);

      card.appendChild(banner);
      card.appendChild(body);
      card.addEventListener('click', () => addExtension(id));
      grid.appendChild(card);
    });

    dialog.appendChild(header);
    dialog.appendChild(grid);
    modal.appendChild(dialog);
  }

  function openExtensionModal() {
    const modal = ensureExtensionModal();
    if (!modal) return;
    renderExtensionModal();
    modal.classList.remove('hidden');
    const closeBtn = modal.querySelector('.ext-modal-close');
    if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus();
  }

  function closeExtensionModal() {
    if (!extModalEl) return;
    extModalEl.classList.add('hidden');
    const addBtn = $('btn-add-extension');
    if (addBtn && typeof addBtn.focus === 'function') addBtn.focus();
  }

  categoryButtons.forEach((b) => {
    b.addEventListener('click', (e) => {
      const rm = e.target && e.target.closest ? e.target.closest('[data-remove-ext]') : null;
      if (rm) {
        e.stopPropagation();
        removeExtension(rm.getAttribute('data-remove-ext'));
        return;
      }
      showCategory(b.getAttribute('data-category'));
    });
    b.addEventListener('keydown', (e) => {
      const rm = e.target && e.target.closest ? e.target.closest('[data-remove-ext]') : null;
      if (rm && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopPropagation();
        removeExtension(rm.getAttribute('data-remove-ext'));
      }
    });
  });

  const btnAddExt = $('btn-add-extension');
  if (btnAddExt) {
    btnAddExt.addEventListener('click', openExtensionModal);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && extModalEl && !extModalEl.classList.contains('hidden')) {
      e.preventDefault();
      closeExtensionModal();
    }
  });

  refreshExtensionRail();
  if (categoryButtons.length) showCategory(categoryButtons[0].getAttribute('data-category'));

  // Keep editor focus/selection intact when clicking a palette chip
  const quickPalette = $('quick-palette');
  if (quickPalette) {
    quickPalette.addEventListener('mousedown', (e) => {
      if (e.target && e.target.closest && e.target.closest('.palette-chip[data-insert]')) {
        e.preventDefault();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Stage size toggle (small / large) + Fullscreen mode + Monitor scaling
  // ---------------------------------------------------------------------------
  function syncStageMonitorScale() {
    const frame = document.querySelector('.canvas-frame');
    const layer = $('stage-monitors-layer');
    if (!frame || !layer) return;
    const w = frame.clientWidth || 480;
    layer.style.setProperty('--stage-scale', String(w / 480));
  }

  const canvasFrameEl = document.querySelector('.canvas-frame');
  if (canvasFrameEl && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncStageMonitorScale).observe(canvasFrameEl);
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', syncStageMonitorScale);
  }

  const sizeButtons = Array.from(document.querySelectorAll('[data-stage-size]'));
  function setStageSize(size, persist) {
    const small = size === 'small';
    document.body.classList.toggle('stage-small', small);
    sizeButtons.forEach((b) => {
      const on = b.getAttribute('data-stage-size') === (small ? 'small' : 'large');
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (persist) {
      try {
        global.localStorage.setItem('pyscratch.stageSize', small ? 'small' : 'large');
      } catch (_) {}
    }
    syncStageMonitorScale();
  }
  sizeButtons.forEach((b) => {
    b.addEventListener('click', () => setStageSize(b.getAttribute('data-stage-size'), true));
  });
  let savedSize = 'large';
  try {
    savedSize = global.localStorage.getItem('pyscratch.stageSize') === 'small' ? 'small' : 'large';
  } catch (_) {}
  setStageSize(savedSize, false);

  const fsBtn = $('btn-stage-fullscreen');
  function setStageFullscreen(active) {
    const on = Boolean(active);
    document.body.classList.toggle('stage-fullscreen', on);
    if (fsBtn) {
      fsBtn.classList.toggle('active', on);
      fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const tip = t(on ? 'stage_fullscreen_exit' : 'stage_fullscreen');
      fsBtn.setAttribute('title', tip);
      fsBtn.setAttribute('aria-label', tip);
    }
    syncStageMonitorScale();
  }
  if (fsBtn) {
    fsBtn.addEventListener('click', () => {
      setStageFullscreen(!document.body.classList.contains('stage-fullscreen'));
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('stage-fullscreen')) {
      e.preventDefault();
      setStageFullscreen(false);
    }
  });

  // ---------------------------------------------------------------------------
  // Sprite list cards + sprite info pane
  // ---------------------------------------------------------------------------
  const thumbCache = new Map();

  function costumeThumbUrl(target, assetsMap) {
    if (!target || !assetsMap) return null;
    const costumes = target.costumes || [];
    const costume = costumes[Number(target.currentCostume) || 0] || costumes[0];
    if (!costume || !costume.md5ext) return null;
    const key = costume.md5ext;
    if (thumbCache.has(key)) return thumbCache.get(key);
    const raw = assetsMap.get(key);
    if (raw == null) return null;
    let url = null;
    try {
      const fmt = String(costume.dataFormat || key.split('.').pop() || '').toLowerCase();
      if (fmt === 'svg') {
        const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
        url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
      } else if (typeof raw !== 'string') {
        url = URL.createObjectURL(new Blob([raw], { type: fmt === 'png' ? 'image/png' : 'image/jpeg' }));
      }
    } catch (_) {
      url = null;
    }
    if (url) thumbCache.set(key, url);
    return url;
  }

  function buildCard(target, idx, active, assetsMap, onSelect) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sprite-card' + (target.isStage ? ' stage-card' : '') + (active ? ' active' : '');
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    const label = target.isStage ? t('stage') : target.name;
    btn.title = label;
    const thumb = document.createElement('span');
    thumb.className = 'sprite-thumb';
    const url = costumeThumbUrl(target, assetsMap);
    if (url) {
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.src = url;
      thumb.appendChild(img);
    }
    const name = document.createElement('span');
    name.className = 'sprite-name';
    name.textContent = label;
    btn.appendChild(thumb);
    btn.appendChild(name);
    if (target.isStage) {
      const cnt = document.createElement('span');
      cnt.className = 'stage-card-meta';
      cnt.textContent = `${t('stage_backdrops_count')}: ${(target.costumes || []).length}`;
      btn.appendChild(cnt);
    }
    btn.addEventListener('click', () => onSelect(idx));
    return btn;
  }

  function updateInfoPane(target) {
    const nameInput = $('sprite-info-name');
    const showBtn = $('sprite-info-show');
    const hideBtn = $('sprite-info-hide');
    const isStage = !target || !!target.isStage;
    if (nameInput) {
      nameInput.dataset.isStage = isStage ? '1' : '0';
      nameInput.value = isStage ? t('stage') : target.name;
      nameInput.disabled = isStage;
    }
    const visible = !isStage && target.visible !== undefined ? !!target.visible : !isStage;
    if (showBtn) {
      showBtn.disabled = isStage;
      showBtn.setAttribute('aria-pressed', visible ? 'true' : 'false');
      showBtn.classList.toggle('active', visible);
    }
    if (hideBtn) {
      hideBtn.disabled = isStage;
      hideBtn.setAttribute('aria-pressed', !isStage && !visible ? 'true' : 'false');
      hideBtn.classList.toggle('active', !isStage && !visible);
    }
    const teleFields = [
      [$('tele-x'), isStage ? '' : Math.round(Number(target.x) || 0)],
      [$('tele-y'), isStage ? '' : Math.round(Number(target.y) || 0)],
      [$('tele-size'), isStage ? '' : Math.round(target.size !== undefined ? Number(target.size) : 100)],
      [$('tele-dir'), isStage ? '' : Math.round(target.direction !== undefined ? Number(target.direction) : 90)]
    ];
    for (const [el, val] of teleFields) {
      if (!el) continue;
      el.disabled = isStage;
      el.placeholder = isStage ? '—' : '';
      if (document.activeElement !== el) { el.value = String(val); }
    }
    const pane = $('sprite-info');
    if (pane) pane.classList.toggle('is-stage', isStage);
  }

  function renderTargets(projectJson, assetsMap, activeIdx, onSelect) {
    const list = $('target-tabs');
    const stageHost = $('stage-selector');
    if (!list || !projectJson) return;
    list.textContent = '';
    if (stageHost) stageHost.textContent = '';
    let activeCard = null;
    projectJson.targets.forEach((tg, idx) => {
      const card = buildCard(tg, idx, idx === activeIdx, assetsMap, onSelect);
      if (idx === activeIdx) activeCard = card;
      if (tg.isStage && stageHost) stageHost.appendChild(card);
      else list.appendChild(card);
    });
    updateInfoPane(projectJson.targets[activeIdx]);
    if (activeCard && !activeCard.classList.contains('stage-card') && activeCard.scrollIntoView) {
      try {
        activeCard.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch (_) {}
    }
  }

  function updateStageCard(stageTarget, assetsMap, isActive, onSelect, stageIdx) {
    const stageHost = $('stage-selector');
    if (!stageHost || !stageTarget) return;
    stageHost.textContent = '';
    const card = buildCard(stageTarget, stageIdx != null ? stageIdx : 0, !!isActive, assetsMap, onSelect || (() => {}));
    stageHost.appendChild(card);
  }

  const infoName = $('sprite-info-name');
  if (infoName) {
    const commit = () => {
      document.dispatchEvent(new CustomEvent('pyscratch:rename-sprite', { detail: { name: infoName.value } }));
    };
    infoName.addEventListener('change', commit);
    infoName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        infoName.blur();
      }
    });
  }

  function setVisible(want) {
    const showBtn = $('sprite-info-show');
    const hideBtn = $('sprite-info-hide');
    if (showBtn) {
      showBtn.setAttribute('aria-pressed', want ? 'true' : 'false');
      showBtn.classList.toggle('active', want);
    }
    if (hideBtn) {
      hideBtn.setAttribute('aria-pressed', want ? 'false' : 'true');
      hideBtn.classList.toggle('active', !want);
    }
    document.dispatchEvent(new CustomEvent('pyscratch:sprite-visible', { detail: { visible: want } }));
  }
  const showBtnEl = $('sprite-info-show');
  const hideBtnEl = $('sprite-info-hide');
  if (showBtnEl) showBtnEl.addEventListener('click', () => setVisible(true));
  if (hideBtnEl) hideBtnEl.addEventListener('click', () => setVisible(false));

  // ---------------------------------------------------------------------------
  // Init + language changes
  // ---------------------------------------------------------------------------
  applyL10n();
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(applyL10n).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['lang']
    });
  }
  showTab('code');

  syncStageMonitorScale();
  global.PyScratchLayout = {
    t,
    renderTargets,
    updateStageCard,
    showTab,
    showCategory,
    setStageSize,
    setStageFullscreen,
    syncStageMonitorScale,
    syncExtensions,
    openExtensionModal,
    closeExtensionModal,
    addExtension,
    removeExtension
  };
})(typeof window !== 'undefined' ? window : globalThis);
