# End-to-end: a paper game, as in the player handout. Phones join with the game code only and watch their table;
# the facilitator enters terms, additional terms, votes and the judges' bonus; scores arrive at the debrief. Run with tests/e2e/run.sh
import json, os, sys, time
from playwright.sync_api import sync_playwright
URL = os.environ.get('BVC_URL', 'http://localhost:8765/index.html')
S = os.environ.get('SHOTS', '/tmp/bvc-shots/')
errs, fails = [], []
def ok(c, msg):
    print(('ok  ' if c else 'FAIL ') + msg)
    if not c: fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    ctx = b.new_context(locale='it-IT', viewport={'width': 1360, 'height': 900})
    def clear(pg):
        for _ in range(5):
            done = True
            if pg.locator('.phasecard').count():
                time.sleep(0.6)
                try: pg.locator('.phasecard').click(force=True, timeout=1500)
                except Exception: pass
                time.sleep(0.4); done = False
            if pg.get_by_role('button', name='Salta il tour').count():
                pg.get_by_role('button', name='Salta il tour').click(); time.sleep(0.8); done = False
            if pg.locator('.overlay[aria-label="Concetto del round"], .overlay[aria-label="Quiz"]').count():
                time.sleep(0.4); pg.keyboard.press('Escape'); time.sleep(0.7); done = False
            if done: break
    def page(name, mobile=False):
        pg = ctx.new_page()
        if mobile: pg.set_viewport_size({'width': 390, 'height': 844})
        pg.on('console', lambda m: m.type == 'error' and errs.append(f'{name}: {m.text}'))
        pg.on('pageerror', lambda e: errs.append(f'{name} PAGEERROR: {e}'))
        return pg

    adm = page('admin')
    adm.goto(URL + '#/admin'); adm.get_by_text('Entra come game master').click()
    adm.get_by_role('button', name='Nuova partita').click()
    adm.locator('.wizard input[type=range]').fill('2')
    ok(adm.get_by_role('button', name='Su carta (consigliato)').get_attribute('aria-pressed') == 'true', 'paper signing is the default for a new game')
    adm.get_by_role('button', name='Crea la partita').click()
    adm.wait_for_selector('.control'); time.sleep(0.5)
    ok(adm.get_by_text('Partita creata: 2 tavoli, 4 squadre.').count() == 1, 'creating a game confirms tables and squads')
    clear(adm)
    db = json.loads(adm.evaluate("localStorage.getItem('bvc-demo-v2')"))
    g = db['games'][-1]; code = g['code']; fac_pin = db['secrets'][g['id']]['1']

    # access tab: no squad PINs, rename with a confirmation
    adm.locator('.tabs [data-tab="access"]').click(); time.sleep(0.3)
    ok(adm.get_by_text('Giocatori: solo il codice partita').count() == 1 and adm.locator('th', has_text='PIN').count() == 1, 'access shows the code for players and only the facilitator PINs')
    box = adm.locator('input.inline').first; box.fill('Volt Paper'); box.press('Enter'); time.sleep(0.5)
    ok(adm.get_by_text('Nome salvato: Volt Paper').count() == 1, 'renaming a squad confirms the new name')
    adm.screenshot(path=S + 'p01-access.png', full_page=True)
    adm.locator('.tabs [data-tab="room"]').click()

    # a player's phone: code and table only
    ph = page('phone', mobile=True)
    ph.goto(f"{URL}#/join?code={code}&t=1"); time.sleep(0.5)
    ph.fill('input[placeholder="es. Giulia"]', 'Anna'); ph.get_by_role('button', name='Entra nella deal room').click()
    ph.wait_for_selector('.gamebar'); time.sleep(0.6); clear(ph)
    ph.screenshot(path=S + 'p02-phone-lobby.png', full_page=True)
    ok(ph.locator('.table-pick .tp.on').count() == 1 and 'Volt Paper' in ph.locator('.table-pick .tp.on').inner_text(), 'the QR link opens the phone on its table')
    fac = page('fac')
    fac.goto(f"{URL}#/join?code={code}&pin={fac_pin}"); fac.fill('input[placeholder="es. Giulia"]', 'Fede')
    fac.get_by_role('button', name='Entra nella deal room').click(); fac.wait_for_selector('.gamebar'); time.sleep(0.5); clear(fac)

    scr = page('screen'); scr.goto(URL + '#/screen/' + g['id']); time.sleep(1.2)
    ok(scr.get_by_text('Lasciate vuoto il PIN e scegliete il vostro tavolo').count() == 1, 'the projector tells players to leave the PIN empty')
    def nxt():
        adm.locator('.ctrl-bar .btn.primary').click(); time.sleep(1.0)
        for pg in (ph, fac, adm): clear(pg)
    nxt()   # brief
    ok('Lettura' in adm.locator('.gb-phase').inner_text(), 'the brief starts as «Read»')
    ph.screenshot(path=S + 'p03-phone-brief.png', full_page=True)
    ok(ph.locator('.tabs [data-tab]').count() == 3 and ph.locator('.tabs [data-tab="deal"], .tabs [data-tab="card"]').count() == 0, 'the phone has Journey, Learn and Leaderboard only: no table, no cards')
    jt = ph.locator('.journey').inner_text()
    ok('walk-away' not in jt.lower(), 'the Journey shows no walk-away')
    nxt()   # negotiate
    ok(fac.locator('.env-paper').count() == 1 and fac.locator('.envbtn').count() == 0 and fac.locator('.feed').count() == 0, 'the facilitator gets paper envelope reminders, no send buttons, no offer feed')
    ok(fac.get_by_text('Quando si chiude la prima leva, o al minuto 9').count() >= 1, 'Envelope B timing matches the handout')
    ok(adm.get_by_text('a tutti').count() == 0, 'no «envelope to every table» button in a paper game')
    fac.screenshot(path=S + 'p04-fac-negotiate.png', full_page=True)
    # free play shows shuffled ladders
    ph.locator('.whatif summary').click(); time.sleep(0.3)
    first = ph.locator('.whatif-round').first.locator('select').first.locator('option').first.inner_text()
    ok(not first.startswith('Luca a zero come condizione'), 'ladder options are not shown in their natural order')
    nxt()   # sign
    fac.wait_for_selector('.scoreform'); time.sleep(0.4)
    ok(fac.get_by_text('Copia dal foglio firme').count() == 1, 'the score form asks to copy from the signing sheet')
    fac.locator('.scoreform input[type=range]').first.fill('4.6')
    fac.locator('.scoreform fieldset').nth(0).locator('.chip').nth(1).click()
    fac.locator('.scoreform fieldset').nth(1).locator('.chip').nth(0).click()
    ok(fac.locator('.side-score .seg').count() == 0, 'no judges\' bonus without additional terms')
    fac.fill('.extra-field textarea', 'Luca vende il 7% con pagamento in due rate.')
    fac.locator('.side-score.startup .seg button', has_text='+5').click()
    fac.locator('.side-score.investor .seg button', has_text='-5').click()
    fac.locator('.side-score.startup input[type=number]').first.fill('8')
    fac.locator('.side-score.investor input[type=number]').first.fill('9')
    fac.screenshot(path=S + 'p05-fac-score.png', full_page=True)
    ok(fac.locator('.sf-split').count() == 0 and fac.locator('.ss-rows').count() == 0, 'the facilitator sees only the two totals')
    fac.get_by_role('button', name='Salva', exact=True).click(); time.sleep(1.2)
    ok(ph.locator('.overlay .score-reveal').count() == 0, 'during the round the phone gets no score')
    ph.locator('.tabs [data-tab="board"]').click(); time.sleep(0.3)
    ok(ph.get_by_role('tab', name='Generale').count() == 0, 'players see the two leagues only')
    adm.locator('.ctrl-bar .btn.primary').click(); time.sleep(3.2)   # debrief
    ph.screenshot(path=S + 'p06-phone-score.png')
    rv = ph.locator('.score-reveal').inner_text() if ph.locator('.score-reveal').count() else ''
    ok(rv.count('/ 105') == 2 and ph.locator('.overlay').count() == 1, 'at the debrief the phone shows both squads\' totals out of 105, and the quiz waits')
    if ph.locator('.score-reveal').count(): ph.get_by_role('button', name='Vai alla classifica').click(); time.sleep(1.0)
    for pg in (ph, fac, adm): clear(pg)
    ph.screenshot(path=S + 'p07-phone-board.png', full_page=True)
    ok('315' in ph.locator('.lb').inner_text(), 'the leaderboard says 315 points at most over three rounds')
    adm.locator('.tabs [data-tab="board"]').click(); time.sleep(0.3)
    ok(adm.get_by_role('tab', name='Generale').count() == 1, 'the game master still has the overall view')
    res = [r for r in json.loads(adm.evaluate("localStorage.getItem('bvc-demo-v2')"))['results'] if r['game_id'] == g['id']][0]
    ok(res['bonus'] == {'f': 5, 'i': -5} and res['result']['f']['bonus'] == 5 and res['result']['i']['bonus'] == -5, 'the judges\' bonus is stored and counted')
    # the game master typing the code alone gets a phone preview, not the control room
    adm.goto(f"{URL}#/join?code={code}&t=1"); time.sleep(0.4)
    adm.fill('input[placeholder="es. Giulia"]', 'GM'); adm.get_by_role('button', name='Entra nella deal room').click(); time.sleep(1.2); clear(adm)
    ok(adm.locator('.preview-banner').count() == 1 and adm.locator('.control').count() == 0 and adm.locator('.tabs [data-tab]').count() == 3, 'the game master entering with the code alone sees the phone preview, not the control room')
    ok(adm.get_by_role('tab', name='Generale').count() == 0, 'the preview hides the overall league, as on a phone')
    adm.screenshot(path=S + 'p09-gm-preview.png', full_page=True)
    adm.get_by_role('button', name='Torna alla sala di controllo').click(); time.sleep(0.8); clear(adm)
    ok(adm.locator('.control').count() == 1, 'one tap goes back to the control room')
    adm.goto(URL + '#/cards/' + g['id']); time.sleep(1)
    ok(adm.locator('.jc dt', has_text='PIN').count() == 2, 'paper join cards carry a PIN for facilitators only')
    adm.screenshot(path=S + 'p08-cards.png', full_page=True)
    b.close()
print('ERRORS:', *errs, sep='\n')
sys.exit(1 if errs or fails else 0)
