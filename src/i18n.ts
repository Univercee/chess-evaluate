import { getSeoConfig, PAGE_PATHS, pageForPath, SeoPage } from './seo';
import { useSyncExternalStore } from 'react';

const en = {
  'app.title': 'Chess Analyzer',
  'app.language': 'Language',
  'player.white': 'White',
  'player.black': 'Black',
  'analysis.bestLines': 'Best lines',
  'analysis.depth': 'Depth',
  'analysis.expand': 'Show full line',
  'analysis.collapse': 'Collapse line',
  'analysis.showArrow': 'Show best move arrow',
  'analysis.engine': 'Engine',
  'analysis.engineLoading': 'Loading engine…',
  'result.whiteWins': 'Checkmate. White wins',
  'result.blackWins': 'Checkmate. Black wins',
  'result.stalemate': 'Stalemate. Draw',
  'result.insufficient': 'Draw: insufficient material',
  'result.threefold': 'Draw: threefold repetition',
  'result.fiftyMoves': 'Draw: 50-move rule',
  'review.start': 'Start game review',
  'review.stop': 'Stop',
  'review.hint': 'Classifies every move of the game with Stockfish. Takes about a minute or two.',
  'review.title': 'Game review',
  'review.analyzing': 'Analyzing the game',
  'review.failed': 'Review failed',
  'review.brilliant': 'Brilliant',
  'review.only': 'Only move',
  'review.best': 'Best move',
  'review.excellent': 'Excellent',
  'review.good': 'Good',
  'review.inaccuracy': 'Inaccuracy',
  'review.mistake': 'Mistake',
  'review.blunder': 'Blunder',
  'review.miss': 'Miss',
  'review.accuracy': 'Accuracy',
  'review.rating': 'Game rating',
  'review.ratingHint': 'Approximate, estimated from accuracy',
  'review.graph': 'Evaluation graph',
  'review.bestWas': 'Best was',
  'review.forced': 'Forced',
  'analysis.engineError': 'Engine error',
  'nav.moves': 'Moves',
  'nav.start': 'Start',
  'nav.first': 'First move',
  'nav.prev': 'Previous move',
  'nav.next': 'Next move',
  'nav.last': 'Last move',
  'nav.variation': 'Variation',
  'nav.backToGame': 'Back to game',
  'nav.emptyFreePlay': 'Make a move on the board.',
  'game.flipBoard': 'Flip board',
  'game.autoFlip': 'Auto-flip board',
  'import.title': 'Import a game',
  'import.usernamePlaceholder': 'Username',
  'import.search': 'Find',
  'import.loading': 'Loading…',
  'import.archives': 'Archives',
  'import.loadMore': 'Load more',
  'import.lastGame': 'Import last game',
  'import.changeUsername': 'Choose another username',
  'import.noRecentGames': 'No games in the last 6 months.',
  'import.noGames': 'No games this month.',
  'import.hint': 'Enter a username to browse their games by month.',
  'import.userNotFound': 'Player not found.',
  'import.noArchives': 'No game archives found for this player.',
  'import.fetchFailed': 'Failed to fetch data.',
  'import.rateLimited': 'Too many requests. Please try again in a minute.',
  'import.loadFailed': 'Failed to load game.',
  'review.ratingHintRated': "Player's rating adjusted for this game's accuracy",
  'play.timeControl': 'Time control',
  'play.unlimited': 'No clock',
  'play.whiteTimeout': 'White ran out of time. Black wins',
  'play.blackTimeout': 'Black ran out of time. White wins',
  'play.timeoutDraw': 'Time ran out, but the opponent can\'t mate. Draw',
  'import.pgnPlaceholder': 'Paste a PGN',
  'import.fenPlaceholder': 'Paste a FEN',
  'import.load': 'Load',
  'footer.tagline': 'Free chess analysis in your browser with Stockfish.',
  'footer.links': 'Site sections',
  'consent.text': "We use Yandex Metrica to see how the site is used. It sets cookies. Allow it?",
  'consent.accept': "Allow",
  'consent.decline': "Decline",
  'privacy.link': "Privacy",
  'privacy.title': "Privacy and analytics",
  'privacy.body': "With your permission the site uses Yandex Metrica (Yandex LLC): pages viewed, browser and device type, approximate region, the site you came from, and which features you use (importing a game, review, playing, player statistics). Usernames, games and moves are not sent. Metrica sets its own cookies. Games are analyzed in your browser and sent nowhere.",
  'privacy.statusGranted': "Analytics is allowed. If you decline, it stops after the page is reloaded.",
  'privacy.statusDenied': "Analytics is declined.",
  'privacy.statusNone': "You have not chosen yet.",
  'privacy.close': "Close",
  'import.invalidPgn': "Couldn't read this PGN.",
  'import.invalidFen': 'Invalid FEN.',
  'nav.play': 'Play',
  'analysis.importHint': 'Import a game from Chess.com or Lichess to analyze it. To play, open the Play tab.',
  'game.closeGame': 'Close game',
  'play.settings': 'New game',
  'play.vsBot': 'Against the bot',
  'play.vsSelf': 'Against yourself',
  'play.strength': 'Bot strength (Elo)',
  'play.approximateElo': 'Approximate: Stockfish can\'t limit itself below 1350',
  'play.color': 'Your color',
  'play.random': 'Random',
  'play.newGame': 'Start',
  'play.undo': 'Take back',
  'play.resign': 'Resign',
  'play.analyze': 'Analyze game',
  'play.showHints': 'Show evaluation and best lines',
  'play.yourMove': 'Your move',
  'play.botThinking': 'Bot is thinking…',
  'play.whiteToMove': 'White to move',
  'play.blackToMove': 'Black to move',
  'play.whiteResigned': 'White resigned. Black wins',
  'play.blackResigned': 'Black resigned. White wins',
  'play.you': 'You',
  'play.botError': 'Bot engine failed to load',
  'nav.screens': 'Screens',
  'nav.analysis': 'Analysis',
  'nav.profile': 'Profile',
  'profile.period': 'Period',
  'profile.period1': '1 month',
  'profile.period3': '3 months',
  'profile.period6': '6 months',
  'profile.period12': '12 months',
  'profile.collect': 'Collect stats',
  'profile.hint': 'Enter a username to collect statistics from their games.',
  'profile.collecting': 'Loading games…',
  'profile.rateLimitWait': 'Rate limited: waiting a minute…',
  'profile.months': 'Months',
  'profile.games': 'Games',
  'profile.gamesShort': 'games',
  'profile.weekOf': 'Week of',
  'profile.timeControl': 'Time control',
  'profile.allTimeClasses': 'All',
  'profile.noGames': 'No games in this period.',
  'profile.results': 'Results',
  'profile.win': 'Win',
  'profile.draw': 'Draw',
  'profile.loss': 'Loss',
  'profile.asWhite': 'As White',
  'profile.asBlack': 'As Black',
  'profile.ratingChart': 'Rating',
  'profile.activityWeeks': 'Games per week',
  'profile.activityMonths': 'Games per month',
  'profile.openings': 'Openings',
  'profile.opening': 'Opening',
  'profile.terminations': 'How games end',
  'profile.inWins': 'In wins',
  'profile.inLosses': 'In losses',
  'profile.opponents': 'Opponents',
  'profile.weaker': 'Lower rated (by 100+)',
  'profile.equal': 'Similar rating (±100)',
  'profile.stronger': 'Higher rated (by 100+)',
  'profile.avgOpponent': 'Average opponent rating',
  'profile.bestWin': 'Best win',
  'profile.streaksAndLength': 'Streaks and game length',
  'profile.longestWin': 'Longest winning streak',
  'profile.longestLoss': 'Longest losing streak',
  'profile.currentStreak': 'Current streak',
  'profile.avgMoves': 'Average moves per game',
  'profile.recentGames': 'Recent games',
  'profile.openOnBoard': 'Open on the board',
  'tc.ultraBullet': 'UltraBullet',
  'tc.bullet': 'Bullet',
  'tc.blitz': 'Blitz',
  'tc.rapid': 'Rapid',
  'tc.classical': 'Classical',
  'tc.daily': 'Daily',
  'tc.correspondence': 'Correspondence',
  'termination.checkmate': 'Checkmate',
  'termination.resignation': 'Resignation',
  'termination.timeout': 'On time',
  'termination.agreement': 'Agreement',
  'termination.repetition': 'Repetition',
  'termination.stalemate': 'Stalemate',
  'termination.insufficient': 'Insufficient material',
  'termination.fiftyMoves': '50-move rule',
  'termination.abandoned': 'Abandoned',
  'termination.other': 'Other',
};

export type TranslationKey = keyof typeof en;

const ru: Record<TranslationKey, string> = {
  'app.title': 'Шахматный анализатор',
  'app.language': 'Язык',
  'player.white': 'Белые',
  'player.black': 'Чёрные',
  'analysis.bestLines': 'Лучшие линии',
  'analysis.depth': 'Глубина',
  'analysis.expand': 'Показать линию полностью',
  'analysis.collapse': 'Свернуть линию',
  'analysis.showArrow': 'Показывать стрелку лучшего хода',
  'analysis.engine': 'Движок',
  'analysis.engineLoading': 'Загрузка движка…',
  'result.whiteWins': 'Мат. Белые победили',
  'result.blackWins': 'Мат. Чёрные победили',
  'result.stalemate': 'Пат. Ничья',
  'result.insufficient': 'Ничья: недостаточно материала',
  'result.threefold': 'Ничья: троекратное повторение',
  'result.fiftyMoves': 'Ничья по правилу 50 ходов',
  'review.start': 'Запустить разбор партии',
  'review.stop': 'Остановить',
  'review.hint': 'Stockfish оценит каждый ход партии. Это займёт минуту-две.',
  'review.title': 'Разбор партии',
  'review.analyzing': 'Анализ партии',
  'review.failed': 'Ошибка анализа',
  'review.brilliant': 'Блестящий ход',
  'review.only': 'Единственный ход',
  'review.best': 'Лучший ход',
  'review.excellent': 'Отличный ход',
  'review.good': 'Хороший ход',
  'review.inaccuracy': 'Неточность',
  'review.mistake': 'Ошибка',
  'review.blunder': 'Зевок',
  'review.miss': 'Упущенная возможность',
  'review.accuracy': 'Точность',
  'review.rating': 'Оценка рейтинга',
  'review.ratingHint': 'Примерная оценка по точности',
  'review.graph': 'График оценки',
  'review.bestWas': 'Лучше было',
  'review.forced': 'Вынужденный ход',
  'analysis.engineError': 'Ошибка движка',
  'nav.moves': 'Ходы',
  'nav.start': 'Начало',
  'nav.first': 'К первому ходу',
  'nav.prev': 'Предыдущий ход',
  'nav.next': 'Следующий ход',
  'nav.last': 'К последнему ходу',
  'nav.variation': 'Вариант',
  'nav.backToGame': 'Вернуться к партии',
  'nav.emptyFreePlay': 'Сделайте ход на доске.',
  'game.flipBoard': 'Перевернуть доску',
  'game.autoFlip': 'Автоповорот доски',
  'import.title': 'Импорт партии',
  'import.usernamePlaceholder': 'Ник игрока',
  'import.search': 'Найти',
  'import.loading': 'Загрузка…',
  'import.archives': 'Архивы',
  'import.loadMore': 'Загрузить ещё',
  'import.lastGame': 'Импорт последней партии',
  'import.changeUsername': 'Выбрать другой ник',
  'import.noRecentGames': 'Нет партий за последние 6 месяцев.',
  'import.noGames': 'В этом месяце партий нет.',
  'import.hint': 'Введите ник, чтобы посмотреть партии игрока по месяцам.',
  'import.userNotFound': 'Игрок не найден.',
  'import.noArchives': 'У игрока нет архивов партий.',
  'import.fetchFailed': 'Не удалось получить данные.',
  'import.rateLimited': 'Слишком много запросов. Попробуйте через минуту.',
  'import.loadFailed': 'Не удалось загрузить партию.',
  'review.ratingHintRated': "Рейтинг игрока с поправкой на точность в этой партии",
  'play.timeControl': 'Контроль времени',
  'play.unlimited': 'Без часов',
  'play.whiteTimeout': 'У белых кончилось время. Чёрные победили',
  'play.blackTimeout': 'У чёрных кончилось время. Белые победили',
  'play.timeoutDraw': 'Время вышло, но соперник не может поставить мат. Ничья',
  'import.pgnPlaceholder': 'Вставьте PGN',
  'import.fenPlaceholder': 'Вставьте FEN',
  'import.load': 'Загрузить',
  'footer.tagline': 'Бесплатный анализ шахматных партий в браузере со Stockfish.',
  'footer.links': 'Разделы сайта',
  'consent.text': "Мы используем Яндекс.Метрику, чтобы понимать, как пользуются сайтом. Она ставит cookie. Разрешить?",
  'consent.accept': "Разрешить",
  'consent.decline': "Отклонить",
  'privacy.link': "Конфиденциальность",
  'privacy.title': "Конфиденциальность и аналитика",
  'privacy.body': "С вашего разрешения сайт использует Яндекс.Метрику (ООО «Яндекс»): просмотренные страницы, тип браузера и устройства, примерный регион, сайт, с которого вы пришли, и какими функциями вы пользуетесь (импорт партии, разбор, игра, статистика игрока). Ники, партии и ходы не передаются. Метрика ставит свои cookie. Партии анализируются в вашем браузере и никуда не отправляются.",
  'privacy.statusGranted': "Аналитика разрешена. Если отклонить, она отключится после перезагрузки страницы.",
  'privacy.statusDenied': "Аналитика отклонена.",
  'privacy.statusNone': "Вы ещё не сделали выбор.",
  'privacy.close': "Закрыть",
  'import.invalidPgn': 'Не удалось прочитать PGN.',
  'import.invalidFen': 'Некорректный FEN.',
  'nav.play': 'Играть',
  'analysis.importHint': 'Импортируйте партию с Chess.com или Lichess, чтобы её разобрать. Играть можно на вкладке «Играть».',
  'game.closeGame': 'Закрыть партию',
  'play.settings': 'Новая партия',
  'play.vsBot': 'С ботом',
  'play.vsSelf': 'С собой',
  'play.strength': 'Сила бота (Elo)',
  'play.approximateElo': 'Примерно: ниже 1350 Stockfish не умеет ограничивать силу',
  'play.color': 'Ваш цвет',
  'play.random': 'Случайно',
  'play.newGame': 'Начать',
  'play.undo': 'Отменить ход',
  'play.resign': 'Сдаться',
  'play.analyze': 'Разобрать партию',
  'play.showHints': 'Показывать оценку и лучшие линии',
  'play.yourMove': 'Ваш ход',
  'play.botThinking': 'Бот думает…',
  'play.whiteToMove': 'Ход белых',
  'play.blackToMove': 'Ход чёрных',
  'play.whiteResigned': 'Белые сдались. Чёрные победили',
  'play.blackResigned': 'Чёрные сдались. Белые победили',
  'play.you': 'Вы',
  'play.botError': 'Не удалось загрузить движок бота',
  'nav.screens': 'Разделы',
  'nav.analysis': 'Анализ',
  'nav.profile': 'Профиль',
  'profile.period': 'Период',
  'profile.period1': '1 мес.',
  'profile.period3': '3 мес.',
  'profile.period6': '6 мес.',
  'profile.period12': '12 мес.',
  'profile.collect': 'Собрать',
  'profile.hint': 'Введите ник, чтобы собрать статистику по партиям игрока.',
  'profile.collecting': 'Загрузка партий…',
  'profile.rateLimitWait': 'Лимит запросов: ждём минуту…',
  'profile.months': 'Месяцы',
  'profile.games': 'Партии',
  'profile.gamesShort': 'партий',
  'profile.weekOf': 'Неделя с',
  'profile.timeControl': 'Контроль времени',
  'profile.allTimeClasses': 'Все',
  'profile.noGames': 'За этот период партий нет.',
  'profile.results': 'Результаты',
  'profile.win': 'Победа',
  'profile.draw': 'Ничья',
  'profile.loss': 'Поражение',
  'profile.asWhite': 'Белыми',
  'profile.asBlack': 'Чёрными',
  'profile.ratingChart': 'Рейтинг',
  'profile.activityWeeks': 'Партий в неделю',
  'profile.activityMonths': 'Партий в месяц',
  'profile.openings': 'Дебюты',
  'profile.opening': 'Дебют',
  'profile.terminations': 'Чем заканчиваются партии',
  'profile.inWins': 'В победах',
  'profile.inLosses': 'В поражениях',
  'profile.opponents': 'Соперники',
  'profile.weaker': 'Слабее (на 100+)',
  'profile.equal': 'Равные (±100)',
  'profile.stronger': 'Сильнее (на 100+)',
  'profile.avgOpponent': 'Средний рейтинг соперников',
  'profile.bestWin': 'Лучшая победа',
  'profile.streaksAndLength': 'Серии и длина партий',
  'profile.longestWin': 'Самая длинная серия побед',
  'profile.longestLoss': 'Самая длинная серия поражений',
  'profile.currentStreak': 'Текущая серия',
  'profile.avgMoves': 'Среднее число ходов',
  'profile.recentGames': 'Последние партии',
  'profile.openOnBoard': 'Открыть на доске',
  'tc.ultraBullet': 'Ультрапуля',
  'tc.bullet': 'Пуля',
  'tc.blitz': 'Блиц',
  'tc.rapid': 'Рапид',
  'tc.classical': 'Классика',
  'tc.daily': 'По переписке',
  'tc.correspondence': 'По переписке',
  'termination.checkmate': 'Мат',
  'termination.resignation': 'Сдача',
  'termination.timeout': 'По времени',
  'termination.agreement': 'По соглашению',
  'termination.repetition': 'Повторение',
  'termination.stalemate': 'Пат',
  'termination.insufficient': 'Недостаток материала',
  'termination.fiftyMoves': 'Правило 50 ходов',
  'termination.abandoned': 'Покинута',
  'termination.other': 'Другое',
};

const zh: Record<TranslationKey, string> = {
  'app.title': '国际象棋分析器',
  'app.language': '语言',
  'player.white': '白方',
  'player.black': '黑方',
  'analysis.bestLines': '最佳着法',
  'analysis.depth': '深度',
  'analysis.expand': '展开完整变化',
  'analysis.collapse': '收起变化',
  'analysis.showArrow': '显示最佳着法箭头',
  'analysis.engine': '引擎',
  'analysis.engineLoading': '正在加载引擎…',
  'result.whiteWins': '将死，白方胜',
  'result.blackWins': '将死，黑方胜',
  'result.stalemate': '逼和，和棋',
  'result.insufficient': '和棋：子力不足',
  'result.threefold': '和棋：三次重复局面',
  'result.fiftyMoves': '和棋：五十步规则',
  'review.start': '开始对局复盘',
  'review.stop': '停止',
  'review.hint': 'Stockfish 将评估对局的每一步，大约需要一两分钟。',
  'review.title': '对局复盘',
  'review.analyzing': '正在分析对局',
  'review.failed': '分析失败',
  'review.brilliant': '妙着',
  'review.only': '唯一着法',
  'review.best': '最佳着法',
  'review.excellent': '优秀',
  'review.good': '好棋',
  'review.inaccuracy': '不精确',
  'review.mistake': '错着',
  'review.blunder': '大错',
  'review.miss': '错失良机',
  'review.accuracy': '准确度',
  'review.rating': '对局等级分',
  'review.ratingHint': '根据准确度估算的近似值',
  'review.graph': '评估曲线',
  'review.bestWas': '最佳着法是',
  'review.forced': '被迫着法',
  'analysis.engineError': '引擎错误',
  'nav.moves': '着法',
  'nav.start': '开局',
  'nav.first': '第一步',
  'nav.prev': '上一步',
  'nav.next': '下一步',
  'nav.last': '最后一步',
  'nav.variation': '变化',
  'nav.backToGame': '返回对局',
  'nav.emptyFreePlay': '在棋盘上走一步棋。',
  'game.flipBoard': '翻转棋盘',
  'game.autoFlip': '自动翻转棋盘',
  'import.title': '导入对局',
  'import.usernamePlaceholder': '用户名',
  'import.search': '查找',
  'import.loading': '加载中…',
  'import.archives': '存档',
  'import.loadMore': '加载更多',
  'import.lastGame': '导入最近一局',
  'import.changeUsername': '更换用户名',
  'import.noRecentGames': '最近 6 个月没有对局。',
  'import.noGames': '本月没有对局。',
  'import.hint': '输入用户名，按月份浏览其对局。',
  'import.userNotFound': '未找到该棋手。',
  'import.noArchives': '未找到该棋手的对局存档。',
  'import.fetchFailed': '获取数据失败。',
  'import.rateLimited': '请求过于频繁，请一分钟后再试。',
  'import.loadFailed': '加载对局失败。',
  'review.ratingHintRated': "根据本局准确度调整后的棋手等级分",
  'play.timeControl': '时间控制',
  'play.unlimited': '不限时',
  'play.whiteTimeout': '白方超时，黑方胜',
  'play.blackTimeout': '黑方超时，白方胜',
  'play.timeoutDraw': '超时，但对方无法将杀。和棋',
  'import.pgnPlaceholder': '粘贴 PGN',
  'import.fenPlaceholder': '粘贴 FEN',
  'import.load': '载入',
  'footer.tagline': '在浏览器中用 Stockfish 免费分析国际象棋。',
  'footer.links': '网站栏目',
  'consent.text': "我们使用 Yandex Metrica 了解网站的使用情况，它会设置 cookie。是否允许？",
  'consent.accept': "允许",
  'consent.decline': "拒绝",
  'privacy.link': "隐私",
  'privacy.title': "隐私与统计",
  'privacy.body': "经你允许，本站使用 Yandex Metrica（Yandex LLC）统计：浏览的页面、浏览器和设备类型、大致地区、来源网站，以及你使用的功能（导入对局、复盘、对弈、棋手统计）。不会发送用户名、对局和着法。Metrica 会设置自己的 cookie。对局在你的浏览器中分析，不会发送到任何地方。",
  'privacy.statusGranted': "已允许统计。若拒绝，将在刷新页面后停止。",
  'privacy.statusDenied': "已拒绝统计。",
  'privacy.statusNone': "你尚未做出选择。",
  'privacy.close': "关闭",
  'import.invalidPgn': '无法读取该 PGN。',
  'import.invalidFen': 'FEN 无效。',
  'nav.play': '对弈',
  'analysis.importHint': '从 Chess.com 或 Lichess 导入对局进行分析。想下棋请打开“对弈”页。',
  'game.closeGame': '关闭对局',
  'play.settings': '新对局',
  'play.vsBot': '人机对弈',
  'play.vsSelf': '自己对弈',
  'play.strength': '机器人强度（Elo）',
  'play.approximateElo': '近似值：Stockfish 无法将强度限制在 1350 以下',
  'play.color': '你的颜色',
  'play.random': '随机',
  'play.newGame': '开始',
  'play.undo': '悔棋',
  'play.resign': '认输',
  'play.analyze': '分析对局',
  'play.showHints': '显示评估和最佳着法',
  'play.yourMove': '轮到你走',
  'play.botThinking': '机器人思考中…',
  'play.whiteToMove': '白方走',
  'play.blackToMove': '黑方走',
  'play.whiteResigned': '白方认输，黑方胜',
  'play.blackResigned': '黑方认输，白方胜',
  'play.you': '你',
  'play.botError': '机器人引擎加载失败',
  'nav.screens': '页面',
  'nav.analysis': '分析',
  'nav.profile': '个人资料',
  'profile.period': '时间范围',
  'profile.period1': '1 个月',
  'profile.period3': '3 个月',
  'profile.period6': '6 个月',
  'profile.period12': '12 个月',
  'profile.collect': '统计',
  'profile.hint': '输入用户名以统计其对局数据。',
  'profile.collecting': '正在加载对局…',
  'profile.rateLimitWait': '请求受限：等待一分钟…',
  'profile.months': '月份',
  'profile.games': '对局',
  'profile.gamesShort': '局',
  'profile.weekOf': '起始周',
  'profile.timeControl': '时间控制',
  'profile.allTimeClasses': '全部',
  'profile.noGames': '该时间段内没有对局。',
  'profile.results': '战绩',
  'profile.win': '胜',
  'profile.draw': '和',
  'profile.loss': '负',
  'profile.asWhite': '执白',
  'profile.asBlack': '执黑',
  'profile.ratingChart': '等级分',
  'profile.activityWeeks': '每周对局',
  'profile.activityMonths': '每月对局',
  'profile.openings': '开局',
  'profile.opening': '开局',
  'profile.terminations': '对局结束方式',
  'profile.inWins': '胜局中',
  'profile.inLosses': '负局中',
  'profile.opponents': '对手',
  'profile.weaker': '等级分低 100 以上',
  'profile.equal': '等级分相近（±100）',
  'profile.stronger': '等级分高 100 以上',
  'profile.avgOpponent': '对手平均等级分',
  'profile.bestWin': '最佳胜局',
  'profile.streaksAndLength': '连胜连败与对局长度',
  'profile.longestWin': '最长连胜',
  'profile.longestLoss': '最长连败',
  'profile.currentStreak': '当前连续',
  'profile.avgMoves': '平均步数',
  'profile.recentGames': '最近对局',
  'profile.openOnBoard': '在棋盘上打开',
  'tc.ultraBullet': '超快棋',
  'tc.bullet': '子弹棋',
  'tc.blitz': '闪电棋',
  'tc.rapid': '快棋',
  'tc.classical': '慢棋',
  'tc.daily': '每日棋',
  'tc.correspondence': '通讯棋',
  'termination.checkmate': '将杀',
  'termination.resignation': '认输',
  'termination.timeout': '超时',
  'termination.agreement': '协议和棋',
  'termination.repetition': '重复局面',
  'termination.stalemate': '逼和',
  'termination.insufficient': '子力不足',
  'termination.fiftyMoves': '50 步规则',
  'termination.abandoned': '弃局',
  'termination.other': '其他',
};

const translations = { en, ru, zh };

export type Language = keyof typeof translations;

export const LANGUAGES: { code: Language; label: string; name: string }[] = [
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'ru', label: 'RU', name: 'Русский' },
  { code: 'zh', label: '中文', name: '中文' },
];

/** BCP 47 locale per language, for <html lang> and date formatting */
const LOCALES: Record<Language, string> = { en: 'en-US', ru: 'ru-RU', zh: 'zh-CN' };

const STORAGE_KEY = 'language';

/**
 * ?lang= in the URL first (each language has its own URL for hreflang), then the saved
 * choice, then the browser locale, falling back to English
 */
function detectLanguage(): Language {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl && fromUrl in translations) return fromUrl as Language;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved in translations) return saved as Language;
  } catch {
    // Storage may be unavailable (private mode, blocked site data)
  }
  const browser = navigator.language?.toLowerCase() ?? '';
  if (browser.startsWith('ru')) return 'ru';
  if (browser.startsWith('zh')) return 'zh';
  return 'en';
}

let language = detectLanguage();
const listeners = new Set<() => void>();

/** og:locale values */
const OG_LOCALES: Record<Language, string> = { en: 'en_US', ru: 'ru_RU', zh: 'zh_CN' };

function setMeta(selector: string, content: string) {
  document.head.querySelector(selector)?.setAttribute('content', content);
}

/** Page shown (its texts come from the SEO config); Root updates it on tab changes */
let page: SeoPage = pageForPath(location.pathname);

/**
 * Reflect the language and page in the document: <html lang>, title, description and social tags
 * from the SEO config, the ?lang= URL (English has none) and the canonical link
 */
function applyToDocument() {
  document.documentElement.lang = LOCALES[language];
  const seo = getSeoConfig();
  const texts = seo?.pages[page]?.[language];
  if (texts) {
    document.title = texts.title;
    setMeta('meta[name="description"]', texts.description);
    setMeta('meta[property="og:title"]', texts.title);
    setMeta('meta[property="og:description"]', texts.description);
    setMeta('meta[name="twitter:title"]', texts.title);
    setMeta('meta[name="twitter:description"]', texts.description);
  }
  setMeta('meta[property="og:locale"]', OG_LOCALES[language]);

  const url = new URL(location.href);
  if (language === 'en') url.searchParams.delete('lang');
  else url.searchParams.set('lang', language);
  if (url.href !== location.href) history.replaceState(history.state, '', url);

  // Canonical/og:url only exist when the build knows the site address (SITE_URL)
  const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical && seo?.siteUrl) {
    const href = `${seo.siteUrl}/${PAGE_PATHS[page]}${language === 'en' ? '' : `?lang=${language}`}`;
    canonical.href = href;
    setMeta('meta[property="og:url"]', href);
  }
}
applyToDocument();

/** Switch the document's title, description and canonical to another page (tab) */
export function setSeoPage(next: SeoPage) {
  if (next === page) return;
  page = next;
  applyToDocument();
}

export function getLanguage(): Language {
  return language;
}

export function setLanguage(next: Language) {
  if (next === language) return;
  language = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Not persisted, but still applied for this session
  }
  applyToDocument();
  listeners.forEach((listener) => listener());
}

/**
 * Current language; re-renders the calling component when it changes.
 * App subscribes, so the whole (non-memoized) tree re-renders with new strings.
 */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Locale of the current language, e.g. for toLocaleDateString */
export function getLocale(): string {
  return LOCALES[language];
}

export function t(key: TranslationKey): string {
  return translations[language][key];
}
