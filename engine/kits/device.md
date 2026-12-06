# device
screen kit | scene src/scenes/example-device.ts | plate plates/device.jpg | motion strip plates/strips/device.jpg (frames at 0.00, 0.80, 1.20, 1.60, 2.40, 3.70 s, left to right)
MARK (the owner's selection): upgrade, into the kit device
DOES: [takes no media] THE PHONE IN HAND, RUNNING THE APP (graphics/objects.ts heldPhone, graphics/screens.ts).
PLATE (a demo on made-up material: a beat draws its own subject): A hand holds a phone: its lock screen takes a notification, the thumb reaches in, and the app opens out of the banner with a looping price tape, the hero symbol lit.
CALLS: everyday objects, app screens
PARAMS: { time?: string (the lock screen's clock, default '9:41'), date?: string, note: { title, body, word } (the banner; `word` is when it drops), openWord?: string (the thumb taps the banner and the app opens), app: { title: string, large?: string (the large title), items: { sym: string, price: number, change: number }[] (3-8, the tape), hero?: string (the symbol lit), heroWord?: string, theme?: 'light' | 'dark' (the app's, default 'dark') }, skin?: string } Its only words are the app's own. The phone stands in the hero's room, from the safe top down to the frame's foot; the factory's captions cross its foot.
RECIPE (the plate's own setting: node run.js kits recipe device [--max]): {"kit":"device","params":{"time":"9:41","date":"Thursday 30 October","note":{"title":"Markets","body":"Your watchlist moved: NVDA is up 6.2% in the last hour.","word":"note"},"openWord":"open","app":{"title":"Markets","large":"Watchlist","hero":"NVDA","heroWord":"hero","items":[{"sym":"AAPL","price":218.4,"change":1.2},{"sym":"MSFT","price":441.9,"change":-0.4},{"sym":"NVDA","price":131.6,"change":6.2},{"sym":"TSLA","price":248.1,"change":-2.1},{"sym":"AMZN","price":186.3,"change":0.8}]}}}
ALSO IN THIS MODULE (no plate draws these; each is one call): `useIcons({ weight, radius, set })` once in init() sets the film's icons to its UI type's stem and corner radius (Lucide or Phosphor, the stroke matched to the type beside them), for every icon the screens draw.
COST: about 738 ms a frame (a 4 s beat about 89 s)
CLIP (node run.js kit device): --alpha draws it on a transparent ground, to lay over other pictures
FAILS / KEEP OFF:
- The screen is rebuilt from a capture of that app in the points a phone uses, never an interface of the kit's own and never passed off as a capture: a real capture goes on the glass (Phone, HF.world).
