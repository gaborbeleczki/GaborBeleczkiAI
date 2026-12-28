"""Builds the game's football database from public data.

Sources (see CREDITS.md): transfermarkt-datasets (CC0), salimt/football-datasets
(NB I squads), vaastav/Fantasy-Premier-League (set-piece takers, xG).
Ratings are our own model: market value corrected for age, then shaped by the
real 2025/26 output of the player. No third-party game ratings are used.

usage: python build_data.py <dir with tm/ salimt/ fpl/> <out dir>
"""
import sys, json, math, unicodedata, hashlib, re
from pathlib import Path
import numpy as np, pandas as pd

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2]); HERE = Path(__file__).parent / 'data'
OUT.mkdir(parents=True, exist_ok=True)
REF = pd.Timestamp('2026-06-30')
norm = lambda s: re.sub(r'[^a-z ]', '', unicodedata.normalize('NFKD', str(s).replace('ø','o').replace('ł','l').replace('Ø','O').replace('Ł','L').replace('ı','i').replace('đ','d').replace('Đ','D')).encode('ascii','ignore').decode().lower()).strip()
def rnd(pid, k):  # deterministic noise in [-1,1]
    return int(hashlib.md5(f'{pid}:{k}'.encode()).hexdigest()[:8], 16) / 0x7fffffff - 1

# ---------- static tables
leagues, clubs = [], []
for ln in (HERE/'clubs.txt').read_text('utf8').splitlines():
    if not ln or ln[0] == '#': continue
    if ln[0] == '@':
        i, n, _, country, iso = ln[1:].split(';'); leagues.append(dict(id=i, name=n, country=country, iso=iso)); continue
    f = ln.split(';'); clubs.append(dict(id=int(f[0]), name=f[1], code=f[2], lg=leagues[-1]['id'], kit=f[3:11], city=f[11]))
nations = [ln.split(';') for ln in (HERE/'nations.txt').read_text('utf8').splitlines() if ln and ln[0] != '#']
cidx = {c['id']: i for i, c in enumerate(clubs)}

P = pd.read_csv(SRC/'tm/players.csv.gz', low_memory=False)
C = pd.read_csv(SRC/'tm/clubs.csv.gz').set_index('club_id')
G = pd.read_csv(SRC/'tm/games.csv.gz', low_memory=False); G = G[G.season == 2025]
A = pd.read_csv(SRC/'tm/appearances.csv.gz'); A = A[A.game_id.isin(G.game_id)]
A = A.merge(G[['game_id', 'competition_type', 'home_club_id', 'away_club_id', 'home_club_goals', 'away_club_goals']], on='game_id')
L = pd.read_csv(SRC/'tm/game_lineups.csv.gz', usecols=['game_id', 'player_id', 'club_id', 'number', 'type', 'date'], low_memory=False)
L = L[L.game_id.isin(G.game_id)].sort_values('date')
NUM = {(int(r.club_id), int(r.player_id)): r.number for r in L.dropna(subset=['number']).itertuples()}
S = pd.read_csv(SRC/'salimt/player_profiles.csv', low_memory=False)
MV = pd.read_csv(SRC/'salimt/player_latest_market_value.csv').groupby('player_id').value.last()

club_comp = A[A.competition_type != 'national_team_competition']
dom = A[A.competition_type == 'domestic_league']
agg = lambda d: d.groupby('player_id').agg(n=('game_id', 'size'), g=('goals', 'sum'), a=('assists', 'sum'), m=('minutes_played', 'sum'), y=('yellow_cards', 'sum'), r=('red_cards', 'sum'))
SL, SA = agg(dom), agg(club_comp)
A['conc'] = np.where(A.player_club_id == A.home_club_id, A.away_club_goals, A.home_club_goals)
CS = A[(A.minutes_played >= 60) & (A.conc == 0) & (A.competition_type == 'domestic_league')].groupby('player_id').size()

# ---------- FPL extras (Premier League only): set pieces, xG
fpl = {}
f25 = pd.read_csv(SRC/'fpl/2025-26-players_raw.csv')
for r in f25.itertuples():
    k = norm(f'{r.first_name} {r.second_name}')
    fpl[k] = dict(xg=float(r.expected_goals), xa=float(r.expected_assists), fk=r.direct_freekicks_order, pk=r.penalties_order, saves=int(r.saves), ck=r.corners_and_indirect_freekicks_order, web=norm(r.web_name))
FK, FT = {}, {}
for k, v in fpl.items(): FT.setdefault(tuple(sorted(k.split())[-1:]), []); FK[k] = v

POS = {'Goalkeeper':'GK','Centre-Back':'CB','Left-Back':'LB','Right-Back':'RB','Defensive Midfield':'DM','Central Midfield':'CM','Attacking Midfield':'AM','Left Midfield':'LM','Right Midfield':'RM','Left Winger':'LW','Right Winger':'RW','Centre-Forward':'ST','Second Striker':'SS'}
GEN = {'Goalkeeper':'GK','Defender':'CB','Midfield':'CM','Attack':'ST'}
ATTR = ['pac','acc','fin','pow','pas','lng','dri','ctl','tac','mrk','hea','str','sta','agg','cur','ref','han','pos']
# offsets vs overall for each position
T = {
 'GK':dict(pac=-26,acc=-24,fin=-60,pow=-22,pas=-18,lng=-12,dri=-45,ctl=-28,tac=-58,mrk=-55,hea=-55,str=-6,sta=-32,agg=-35,cur=-55,ref=2,han=0,pos=-1),
 'CB':dict(pac=-9,acc=-12,fin=-34,pow=-14,pas=-8,lng=-9,dri=-18,ctl=-8,tac=3,mrk=3,hea=2,str=3,sta=-7,agg=-1,cur=-32),
 'LB':dict(pac=3,acc=3,fin=-24,pow=-10,pas=-3,lng=-1,dri=-3,ctl=-2,tac=-1,mrk=-1,hea=-12,str=-8,sta=3,agg=-4,cur=-8),
 'DM':dict(pac=-10,acc=-9,fin=-17,pow=-5,pas=1,lng=0,dri=-5,ctl=1,tac=2,mrk=2,hea=-7,str=0,sta=2,agg=1,cur=-12),
 'CM':dict(pac=-7,acc=-5,fin=-9,pow=-2,pas=3,lng=2,dri=0,ctl=3,tac=-7,mrk=-7,hea=-13,str=-6,sta=3,agg=-6,cur=-3),
 'AM':dict(pac=-3,acc=0,fin=-3,pow=-2,pas=3,lng=1,dri=3,ctl=4,tac=-24,mrk=-25,hea=-17,str=-13,sta=-3,agg=-17,cur=1),
 'LW':dict(pac=5,acc=6,fin=-3,pow=-3,pas=-1,lng=-2,dri=4,ctl=3,tac=-32,mrk=-34,hea=-19,str=-14,sta=-2,agg=-20,cur=-1),
 'ST':dict(pac=0,acc=0,fin=3,pow=2,pas=-9,lng=-15,dri=-2,ctl=1,tac=-40,mrk=-40,hea=0,str=0,sta=-5,agg=-9,cur=-8),
}
T['RB']=T['LB']; T['RW']=T['LW']; T['LM']=T['RM']={k:(T['LW'][k]*2+T['CM'][k])/3 for k in T['LW']}; T['SS']={k:(T['ST'][k]+T['AM'][k])/2 for k in T['ST']}
W = { # weights: which attributes make the position rating
 'GK':dict(ref=.38,han=.27,pos=.25,pas=.05,lng=.05),
 'CB':dict(tac=.24,mrk=.24,hea=.13,str=.14,pac=.08,pas=.07,ctl=.06,agg=.04),
 'LB':dict(pac=.12,acc=.09,tac=.18,mrk=.16,lng=.12,pas=.1,ctl=.08,sta=.09,dri=.06),
 'DM':dict(tac=.2,mrk=.19,pas=.18,lng=.09,ctl=.12,sta=.08,str=.08,agg=.06),
 'CM':dict(pas=.24,lng=.13,ctl=.17,dri=.1,tac=.08,sta=.1,fin=.06,mrk=.06,pow=.06),
 'AM':dict(pas=.2,ctl=.18,dri=.17,fin=.13,lng=.08,acc=.09,pow=.07,cur=.08),
 'LW':dict(pac=.17,acc=.14,dri=.2,ctl=.14,fin=.14,pas=.11,lng=.05,cur=.05),
 'ST':dict(fin=.28,ctl=.14,pow=.11,pac=.11,acc=.08,hea=.11,str=.08,dri=.09),
}
W['RB']=W['LB']; W['RW']=W['LW']; W['LM']=W['RM']=W['LW']; W['SS']=W['AM']

# hand-set traits for players whose style is widely known (delta vs the model)
TRAIT = {
 'kylian mbappe':'pac+12 acc+11 fin+3 str-2','erling haaland':'pac+5 fin+6 str+14 pow+7 hea+6 dri-9 lng-12','lamine yamal':'dri+6 cur+9 pas+5 ctl+3','vinicius junior':'pac+7 acc+7 dri+4 fin-2',
 'mohamed salah':'pac+3 fin+6 cur+6','harry kane':'fin+7 pow+7 pas+10 lng+16 pac-14 acc-14','lionel messi':'dri+7 pas+8 cur+13 fin+6 pac-15 sta-14','cristiano ronaldo':'fin+7 hea+12 pow+8 pac-6 sta-8',
 'kevin de bruyne':'lng+10 pas+7 cur+9 pow+8 pac-9 sta-7','luka modric':'pas+8 lng+9 ctl+7 cur+9 pac-9','virgil van dijk':'hea+8 str+9 lng+10','dominik szoboszlai':'pow+11 cur+13 lng+8 sta+8 pac+5 tac+6','federico valverde':'pow+9 sta+9 pac+9',
 'achraf hakimi':'pac+8 acc+6 sta+5','alphonso davies':'pac+13 acc+12','theo hernandez':'pac+9 pow+8','trent alexanderarnold':'lng+15 pas+10 cur+17 tac-5','bukayo saka':'cur+6 sta+6','jude bellingham':'str+9 fin+7 sta+4','robert lewandowski':'fin+7 hea+8 pac-13',
 'joshua kimmich':'pas+8 lng+12 cur+10 pac-7','florian wirtz':'pas+6 dri+5 ctl+4','jamal musiala':'dri+8 ctl+5','pedri':'pas+7 ctl+7 dri+5','ousmane dembele':'pac+7 dri+6','khvicha kvaratskhelia':'dri+6 cur+5 tac+8','lautaro martinez':'fin+4 agg+16 hea+4',
 'rodri':'pas+7 lng+7 pow+5 str+7','declan rice':'cur+10 sta+8 lng+5','bruno fernandes':'pas+6 lng+10 cur+10 sta+9 pow+7','son heungmin':'fin+7 cur+7','antoine griezmann':'pas+5 cur+7 pac-8','jan oblak':'ref+2 pas-6','gianluigi donnarumma':'ref+4 pas-6','alisson':'ref+2 pas+10','ederson':'pas+22 lng+24',
 'thibaut courtois':'ref+3 pos+2','manuel neuer':'pas+18 lng+18','david raya':'pas+14 lng+14','peter gulacsi':'ref+2','denes dibusz':'ref+2 pos+2','milos kerkez':'pac+6 sta+7 agg+8','willi orban':'hea+8 mrk+3 pac-8','roland sallai':'pac+5 sta+4','barnabas varga':'hea+15 fin+5 str+7 pac-5','balazs dzsudzsak':'cur+22 lng+15 pow+10 pac-18 sta-15',
 'daniel lukacs':'fin+5 pac+4','aljosa matko':'fin+6 dri+3 pac+4','nadhir benbouali':'fin+5 hea+7 str+6','daniel bode':'hea+16 str+12 fin+8 pac-26 sta-20','michael olise':'cur+7 pas+7 dri+4','raphinha':'cur+7 sta+7 pac+3','cole palmer':'cur+5 pas+5 fin+4','nico williams':'pac+9 acc+9','rafael leao':'pac+10 str+10',
 'victor osimhen':'hea+8 pac+9 pow+4','alexander isak':'dri+7 pac+5','viktor gyokeres':'str+10 pac+5 pow+7','julian alvarez':'cur+9 sta+10 pow+5','marcus rashford':'pac+7 pow+7 cur+8','martin degaard':'pas+7 dri+4 ctl+5','martin odegaard':'pas+7 dri+4 ctl+5','bernardo silva':'dri+5 ctl+7 sta+10 pac-9','phil foden':'dri+5 ctl+5',
 'vitinha':'pas+8 ctl+7','joao neves':'pas+4 agg+8 sta+8','nuno mendes':'pac+9','william saliba':'pac+7 ctl+4','antonio rudiger':'pac+8 agg+15 str+7','ronald araujo':'pac+8 str+6','micky van de ven':'pac+17 acc+13','ruben dias':'mrk+3 pac-7','marquinhos':'mrk+2 hea+4','hakan calhanoglu':'cur+15 lng+10 pow+8','nicolo barella':'sta+9 agg+8','james rodriguez':'cur+14 lng+12 pas+8 pac-14 sta-14',
 'james wardprowse':'cur+26 lng+15','granit xhaka':'lng+10 pas+5 pow+8 pac-12','exequiel palacios':'pas+2','lucas paqueta':'dri+4 str+4','angel di maria':'cur+13 lng+10 dri+5 pac-6','neymar':'dri+11 cur+13 pas+9 ctl+9 pac-3 sta-14','raul jimenez':'hea+10','harry maguire':'hea+12 str+7 pac-13','adama traore':'pac+18 str+22 acc+15','jeremy doku':'dri+10 acc+11 pac+7 fin-6',
 'alex toth':'pas+4 sta+5','marton dardai':'pas+4','andras schafer':'agg+12 sta+7 hea+7','loic nego':'pac+4 sta+5','bendeguz bolla':'pac+7 sta+7','callum styles':'sta+5 cur+4','zsolt nagy':'cur+9 pow+10','attila fiola':'agg+12 mrk+3 pac-8',
}
DARK = {'Senegal','Nigeria','Ghana','Cote d\'Ivoire','Mali','Cameroon','Guinea','Guinea-Bissau','DR Congo','Congo','Angola','Gabon','Benin','Burkina Faso','Togo','The Gambia','Sierra Leone','Liberia','Kenya','Uganda','Tanzania','Zambia','Zimbabwe','Mozambique','South Africa','Haiti','Jamaica','Cape Verde','Equatorial Guinea','Central African Republic','Chad','Niger','Mauritania','Sudan','Burundi','Rwanda','Trinidad and Tobago','Curacao','Suriname','Comoros','Madagascar','Martinique','Guadeloupe','French Guiana'}
MIX = {'France':.55,'England':.45,'Netherlands':.42,'Belgium':.4,'Brazil':.5,'Portugal':.35,'United States':.35,'Colombia':.5,'Ecuador':.65,'Canada':.45,'Switzerland':.3,'Germany':.27,'Sweden':.27,'Denmark':.2,'Norway':.18,'Austria':.2,'Spain':.14,'Italy':.1,'Panama':.65,'Honduras':.6,'Costa Rica':.35,'Uruguay':.15,'Venezuela':.35,'Dominican Republic':.6,'Cuba':.6,'Israel':.12}
MID = {'Morocco','Algeria','Tunisia','Egypt','Libya','Türkiye','Turkey','Iran','Iraq','Saudi Arabia','Qatar','Jordan','Syria','Lebanon','Palestine','Mexico','Peru','Chile','Bolivia','Paraguay','Honduras','El Salvador','Guatemala','Colombia','Venezuela','Indonesia','Philippines','Uzbekistan','India'}
ASIA = {'Japan','Korea, South','Korea, North','China','Vietnam','Thailand','Mongolia','Malaysia','Indonesia','Philippines','Uzbekistan','Kazakhstan'}
# hand-set looks: skin 0..1 , hair style, hair colour, beard
LOOK = {'ethan mbappe':(.6,'buzz','black',0),'erling haaland':(.05,'bun','blond',0),'kevin de bruyne':(.05,'short','ginger',1),'kylian mbappe':(.62,'buzz','black',0),'mohamed salah':(.42,'curly','black',2),'lionel messi':(.15,'short','brown',2),'cristiano ronaldo':(.25,'short','black',0),'vinicius junior':(.8,'buzz','black',0),'lamine yamal':(.55,'curly','black',0),'harry kane':(.08,'short','blond',1),'virgil van dijk':(.62,'bun','black',2),'dominik szoboszlai':(.1,'short','brown',1),'luka modric':(.08,'long','blond',0),'jude bellingham':(.55,'buzz','black',0),'robert lewandowski':(.08,'short','brown',0),'son heungmin':(.18,'short','black',0),'bukayo saka':(.85,'buzz','black',0),'neymar':(.42,'short','black',1),'marc cucurella':(.12,'long','brown',1),'antoine griezmann':(.1,'long','blond',1),'cole palmer':(.1,'short','brown',0),'declan rice':(.08,'short','brown',1),'balazs dzsudzsak':(.1,'short','brown',1),'daniel bode':(.08,'bald','brown',2),'achraf hakimi':(.45,'short','black',1),'alisson':(.12,'short','brown',2),'ibrahima konate':(.88,'buzz','black',1),'serge gnabry':(.65,'short','black',1),'michael olise':(.5,'curly','black',0),'pedri':(.15,'short','black',1),'ederson':(.2,'buzz','black',2)}

iso_all, natnames = [], []
def nat_i(n):
    if n not in natnames: natnames.append(n)
    return natnames.index(n)
def short(n):
    t = n.split()
    if len(t) == 1: return n
    parts = ('de','van','der','den','von','di','da','dos','do','del','della','le','la','el','al','ter','ten','mac','bin','ben')
    i = len(t) - 1
    if t[-1] in ('Jr.','Júnior','Junior','Jr'): return n if len(n) < 16 else ' '.join(t[-2:])
    while i > 1 and t[i-1].lower() in parts: i -= 1
    return ' '.join(t[i:])

def rate(value, age, mins, lg):
    v = max(value, 25000) * (.72 if lg == 'GB1' else 1)          # Premier League prices are inflated
    if age > 27: v *= 1.22 ** min(age - 27, 11)
    if age < 23: v *= .84 ** (23 - max(age, 16))
    o = 77 + 11 * (math.log10(v) - 7)
    if v < 6e5: o += (5.78 - math.log10(v)) * 4.5          # flatten the bottom
    o += (min(mins, 3000) / 3000 - .5) * 2.2
    return min(o, 93)

def attributes(pid, name, pos, o, age, h, st, lgk, foot):
    base = T[pos]; at = {}
    for k in ATTR: at[k] = o + base.get(k, -60 if k in ('ref','han','pos') else 0) * (1.0) + rnd(pid, k) * 4.2
    if pos != 'GK':
        for k in ('ref','han','pos'): at[k] = 12 + abs(rnd(pid, k)) * 10
        h = h or 181
        at['hea'] += (h - 182) * .75; at['str'] += (h - 182) * .45 + (age - 24) * .35; at['pac'] -= max(0, h - 184) * .35; at['acc'] -= (h - 180) * .45
        if age > 29: at['pac'] -= (age - 29) * 1.5; at['acc'] -= (age - 29) * 1.7; at['sta'] -= (age - 29) * 1.1; at['pas'] += (age - 29) * .5; at['mrk'] += (age - 29) * .5
        if age < 23: at['pac'] += 2; at['acc'] += 2.5; at['mrk'] -= 1.5
        n90 = max(st['m'], 1) / 90
        if n90 > 8:
            g90, a90, y90 = st['g'] / n90, st['a'] / n90, st['y'] / n90
            exp_g = {'ST':.42,'SS':.33,'LW':.26,'RW':.26,'AM':.22,'LM':.16,'RM':.16,'CM':.1,'DM':.06,'CB':.05,'LB':.04,'RB':.04}[pos]
            exp_a = {'ST':.13,'SS':.19,'LW':.2,'RW':.2,'AM':.22,'LM':.17,'RM':.17,'CM':.13,'DM':.08,'CB':.03,'LB':.12,'RB':.12}[pos]
            c = min(1, n90 / 22)
            at['fin'] += np.clip((g90 - exp_g) * 17, -6, 9) * c; at['pow'] += np.clip((g90 - exp_g) * 9, -3, 5) * c
            at['pas'] += np.clip((a90 - exp_a) * 18, -4, 7) * c; at['lng'] += np.clip((a90 - exp_a) * 16, -4, 6) * c
            at['agg'] += np.clip((y90 - .17) * 45, -8, 12) * c
            at['sta'] += np.clip((st['m'] - 1700) / 1400 * 5, -5, 6)
    else:
        at['han'] += ((h or 190) - 190) * .25
    k = norm(name)
    fx = fpl.get(k) if lgk == 'GB1' else None
    if fx:
        if fx['fk'] == 1: at['cur'] += 11
        elif fx['fk'] == 2: at['cur'] += 6
        if fx['ck'] == 1: at['cur'] += 4; at['lng'] += 3
        if fx['pk'] == 1: at['fin'] += 2
    for tok in TRAIT.get(k, '').split():
        m = re.match(r'([a-z]+)([+-]\d+)', tok); at[m[1]] += int(m[2])
    w = W[pos]; cur = sum(at[q] * x for q, x in w.items()) / sum(w.values()); d = o - cur
    for q in at: at[q] += d * (1 if q in w else .5)
    lim = {}
    return [int(round(np.clip(at[q], 8, 98))) for q in ATTR]

def look(pid, name, cit, bcountry):
    k = norm(name)
    if k in LOOK: s, h, c, b = LOOK[k]; return [round(s, 2), h, c, b]
    r = (rnd(pid, 'skin') + 1) / 2; r2 = (rnd(pid, 'sk2') + 1) / 2
    cits = [x for x in (cit, bcountry) if isinstance(x, str)]
    if any(x in ASIA for x in cits): s, dark = .16 + r2 * .1, 'a'
    elif any(x in DARK for x in cits) or r < max([MIX.get(x, .03) for x in cits] or [.05]): s, dark = .6 + r2 * .38, 'd'
    elif any(x in MID for x in cits): s, dark = .26 + r2 * .22, 'm'
    else: s, dark = .02 + r2 * .2, 'l'
    q = (rnd(pid, 'hair') + 1) / 2
    if dark == 'd': h = 'buzz' if q < .5 else 'curly' if q < .68 else 'afro' if q < .78 else 'bald' if q < .86 else 'braids' if q < .94 else 'short'
    else: h = 'short' if q < .62 else 'side' if q < .78 else 'buzz' if q < .87 else 'curly' if q < .92 else 'long' if q < .96 else 'bun' if q < .98 else 'bald'
    q = (rnd(pid, 'hc') + 1) / 2
    nord = any(x in ('Sweden','Norway','Denmark','Finland','Iceland','Netherlands','Germany','Poland','England','Scotland','Ukraine','Russia','Lithuania','Latvia','Estonia') for x in cits)
    c = 'black' if dark in 'dam' and q < .92 else 'blond' if q < (.4 if nord else .12) else 'ginger' if q > .97 else 'brown' if q < .72 else 'black'
    if dark == 'a': s = -s  # negative marks the third face family
    b = 0 if q < .5 else 1 if q < .82 else 2
    return [round(s, 2), h, c, b]

players, index = [], {}
ISO = dict(json.loads((HERE/'iso.json').read_text()))
ZERO = dict(n=0, g=0, a=0, m=0, y=0, r=0)
def add(pid, name, cit, born, bcountry, pos, foot, h, val, club, lgk, caps=0, icg=0, num=None, sl=None, goals=None, extra=0):
    age = (REF - pd.Timestamp(born)).days / 365.25 if isinstance(born, str) and born[:2] in ('19','20') else 25.0
    st = SA.loc[pid].to_dict() if pid in SA.index else dict(ZERO); lg = SL.loc[pid].to_dict() if pid in SL.index else dict(ZERO)
    if goals is not None: lg['g'] = goals
    val = 0 if val != val else int(val); h = h if h == h and h > 150 else (190 if pos in ('GK','CB') else 180) + int(rnd(pid, 'h') * 5)
    o = rate(val, age, st['m'] or (1600 if lgk == 'UNG1' else 300), lgk)
    if goals: o += min(goals, 18) * .22
    o = float(np.clip(o, 42, 93)); pot = o + (max(0, 26 - age) * (1.55 + rnd(pid, 'pot') * .8) if age < 26 else 0); pot = min(max(pot, o), 95 - (0 if o > 80 else 3))
    at = attributes(pid, name, pos, o, age, h, st, lgk, foot)
    cs = int(CS.get(pid, 0))
    x = fpl.get(norm(name)) if lgk == 'GB1' else None
    row = [pid, name, short(name), nat_i(cit if isinstance(cit, str) else 'Unknown'), born[:10] if isinstance(born, str) else '2001-01-01', pos, {'left':'L','right':'R','both':'B'}.get(foot, 'R'), int(h), round(val / 1000), int(round(o)), int(round(pot)), at,
           [int(lg['n']), int(lg['g']), int(lg['a']), int(lg['m']), int(lg['y']), int(lg['r']), cs, int(st['n']), int(st['g']), int(st['a'])] + ([round(x['xg'], 1), round(x['xa'], 1)] if x and lg['m'] else []),
           look(pid, name, cit, bcountry), num or 0, int(caps) if caps == caps else 0, int(icg) if icg == icg else 0]
    if extra: row.append(1)
    index[pid] = len(players); players.append(row); return index[pid]

dom_club = dom.sort_values('date').groupby('player_id').player_club_id.last()
P['pos'] = P.sub_position.map(POS).fillna(P.position.map(GEN)); P = P[P.pos.notna()]
for c in clubs:
    if c['lg'] == 'UNG1': continue
    q = P[((P.current_club_id == c['id']) & (P.last_season >= 2025)) & P.player_id.map(lambda i: dom_club.get(i, c['id']) == c['id'] or i not in dom_club.index)].copy()
    q['mins'] = q.player_id.map(SA.m).fillna(0); q['val'] = q.market_value_in_eur.fillna(0)
    q['score'] = q.mins / 3000 + np.log10(q.val.clip(lower=3e4)) * .55
    gk = q[q.pos == 'GK'].sort_values('score', ascending=False).head(3); of = q[q.pos != 'GK'].sort_values('score', ascending=False).head(24)
    c['sq'] = []
    for r in pd.concat([gk, of]).itertuples():
        n = NUM.get((c['id'], r.player_id)); n = int(n) if n is not None and str(n).replace('.0','').isdigit() else None
        c['sq'].append(add(int(r.player_id), r.name, r.country_of_citizenship, r.date_of_birth, r.country_of_birth, r.pos, r.foot, r.height_in_cm, r.val, c['id'], c['lg'], r.international_caps, r.international_goals, n))
    cr = C.loc[c['id']]; c['st'] = cr.stadium_name; c['cap'] = int(cr.stadium_seats)

# ---------- NB I
REAL = [[6055,69],[279,68],[12163,53],[84,53],[1391,48],[37169,46],[708,40],[30613,40],[6058,40],[634,38],[9241,28],[24031,22]]
S['pp'] = S.position.fillna('').str.split(' - ').str[-1].map(POS).fillna(S.main_position.map({'Midfield':'CM','Attack':'ST','Defender':'CB'}))
extra = [l.split(';') for l in (HERE/'hu_extra.txt').read_text('utf8').splitlines() if l and l[0] != '#']
HG = {410170: 17}  # 2025/26 league goals reported by nemzetisport.hu / m4sport.hu
HU = {6055:('ETO Park',15600),279:('Groupama Aréna',22043),12163:('Fehérvári úti Stadion',6150),84:('Nagyerdei Stadion',20340),1391:('ZTE Aréna',11200),37169:('Pancho Aréna',3816),708:('Szusza Ferenc Stadion',12670),30613:('Várkerti Stadion',3385),6058:('Városi Stadion',8150),634:('Hidegkuti Nándor Stadion',5014),9241:('Diósgyőri Stadion',14680),24031:('Kolorcity Aréna',4500)}
FN = 'Bence Máté Levente Dominik Ádám Kristóf Zalán Milán Botond Marcell Balázs Gergő Áron Norbert Soma Barnabás Zsombor Olivér Benett Csongor Donát Vince Márton Hunor'.split()
LN = 'Kovács Nagy Szabó Tóth Horváth Varga Kiss Molnár Németh Farkas Balogh Papp Takács Juhász Lakatos Mészáros Oláh Simon Rácz Fekete Szilágyi Török Fehér Gál Pintér Szűcs Kocsis Orsós Fodor Szalai Sipos Lukács'.split()
seq = 0
for c in [c for c in clubs if c['lg'] == 'UNG1']:
    q = S[(S.current_club_id == c['id']) & S.player_name.notna() & S.pp.notna()].copy(); q['val'] = q.player_id.map(MV).fillna(75000)
    c['sq'] = []; ex = [e for e in extra if int(e[0]) == c['id']]
    for r in q.sort_values('val', ascending=False).head(26).itertuples():
        nm = re.sub(r' \(\d+\)$', '', r.player_name); n = NUM.get((c['id'], r.player_id)); n = int(n) if n is not None and str(n).replace('.0','').isdigit() else None
        c['sq'].append(add(int(r.player_id), nm, str(r.citizenship).split('  ')[0], str(r.date_of_birth), r.country_of_birth, r.pp, r.foot, r.height, r.val, c['id'], 'UNG1', num=n, goals=HG.get(int(r.player_id))))
    for k, e in enumerate(ex):
        if any(norm(players[i][1]) == norm(e[1]) for i in c['sq']): continue
        c['sq'].append(add(9_000_000 + c['id'] * 100 + k, e[1], e[2], e[3], e[2], e[4], e[5], float(e[6]), float(e[7]) * 1000, c['id'], 'UNG1', num=int(e[9]) if e[9] else None, goals=int(e[8]) if e[8] else None))
    need = {'GK':3,'CB':4,'LB':2,'RB':2,'DM':2,'CM':3,'AM':1,'LW':2,'RW':2,'ST':3}
    have = {}
    for i in c['sq']: have[players[i][5]] = have.get(players[i][5], 0) + 1
    for p, n in need.items():
        alt = {'LW':'LM','RW':'RM','AM':'SS'}.get(p); hv = have.get(p, 0) + have.get(alt, 0)
        for _ in range(max(0, n - hv - (0 if p in ('GK','CB') else len(c['sq']) > 20))):
            seq += 1; k = 9_900_000 + seq
            nm = f"{LN[int((rnd(k,'l')+1)*16)%32]} {FN[int((rnd(k,'f')+1)*12)%24]}"; ln, fn = nm.split()
            c['sq'].append(add(k, f'{fn} {ln}', 'Hungary', f'{2006 + seq % 3}-0{1 + seq % 9}-1{seq % 9}', 'Hungary', p, 'left' if p in ('LB','LW') else 'right', 180 + rnd(k, 'hh') * 7 + (8 if p in ('GK','CB') else 0), 90000 + 60000 * rnd(k, 'v'), c['id'], 'UNG1', extra=1))
    c['st'], c['cap'] = HU[c['id']]

# pull NB I squads towards the real final table
for cid, pts in REAL:
    c = clubs[cidx[cid]]; b = sorted((players[i][9] for i in c['sq']), reverse=True)[:14]; d = ((61.5 + (pts - 22) / 47 * 9.5) - sum(b) / 14) * .7
    for i in c['sq']:
        players[i][9] = int(round(players[i][9] + d)); players[i][10] = int(round(players[i][10] + d)); players[i][11] = [int(np.clip(round(v + d), 8, 97)) for v in players[i][11]]

# ---------- shirt numbers: fill gaps
pref = {'GK':[1,12,31],'CB':[4,5,3,15,25],'LB':[3,33,23],'RB':[2,22,24],'DM':[6,16,14],'CM':[8,18,20,14],'AM':[10,21],'LM':[11,17],'RM':[7,17],'LW':[11,17,27],'RW':[7,19,77],'ST':[9,19,29,99],'SS':[10,21]}
for c in clubs:
    used = set()
    for i in sorted(c['sq'], key=lambda i: -players[i][9]):
        if players[i][14] in used: players[i][14] = 0
        if players[i][14]: used.add(players[i][14])
    for i in sorted(c['sq'], key=lambda i: -players[i][9]):
        if not players[i][14]:
            for n in pref[players[i][5]] + list(range(26, 99)):
                if n not in used: players[i][14] = n; used.add(n); break

# ---------- national teams
nts = []
ntapp = A[A.competition_type == 'national_team_competition'].groupby('player_id').player_club_id.last()
ALIAS = {'Czechia':'Czech Republic','South Korea':'Korea, South'}
for f in nations:
    t = int(f[0]); cn = ALIAS.get(f[1], f[1]); an = P.player_id.map(ntapp); cap = P.international_caps.fillna(0)
    q = P[(P.last_season >= 2025) & ((P.current_national_team_id == t) | (an == t) | ((P.country_of_citizenship == cn) & (cap > 0) & P.current_national_team_id.isna() & an.isna()))].copy()
    q['val'] = q.market_value_in_eur.fillna(0); q['age'] = (REF - pd.to_datetime(q.date_of_birth, errors='coerce')).dt.days / 365.25
    q['o'] = [rate(v, a if a == a else 25, 1800, '') for v, a in zip(q.val, q.age)]; q['o'] += np.minimum(q.international_caps.fillna(0), 60) * .05
    sel = []
    for ps, n in ((['GK'],3),(['CB'],5),(['LB'],2),(['RB'],2),(['DM','CM'],5),(['AM','SS'],2),(['LW','LM'],2),(['RW','RM'],2),(['ST'],3)): sel += list(q[q.pos.isin(ps)].sort_values('o', ascending=False).head(n).itertuples())
    ids = []
    for r in sel:
        i = index.get(int(r.player_id))
        if i is None: i = add(int(r.player_id), r.name, r.country_of_citizenship, r.date_of_birth, r.country_of_birth, r.pos, r.foot, r.height_in_cm, r.val, 0, '', r.international_caps, r.international_goals)
        ids.append(i)
    nts.append(dict(id=int(f[0]), name=f[1], hu=f[2], code=f[3], iso=f[4], kit=f[5:], sq=ids))

# ---------- real fixtures and results
for l in leagues:
    ids = [c['id'] for c in clubs if c['lg'] == l['id']]; ix = {c: k for k, c in enumerate(ids)}
    g = G[(G.competition_id == l['id'])].sort_values('date'); out = []
    for r in g.itertuples():
        m = re.match(r'(\d+)', str(r.round))
        if m and r.home_club_id in ix and r.away_club_id in ix: out.append([int(m[1]), r.date, ix[r.home_club_id], ix[r.away_club_id], int(r.home_club_goals), int(r.away_club_goals)])
    l['fx'] = out
# final NB I table 2025/26 (RSSSF): club, points
leagues[-1]['real'] = REAL

db = dict(season='2025/26', attrs=ATTR, nats=[[n, ISO.get(n, '')] for n in natnames], leagues=leagues, clubs=clubs, nations=nts, players=players)
s = json.dumps(db, ensure_ascii=False, separators=(',', ':')); (OUT/'db.json').write_text(s, 'utf8')
print(len(players), 'players', len(s) // 1024, 'KB', {l['id']: len(l['fx']) for l in leagues}, 'missing iso', [n for n in natnames if n not in ISO])
if __name__ == '__main__':
    def show(n):
        for p in players:
            if n in norm(p[1]): print(p[1], p[5], p[9], p[10], dict(zip(ATTR, p[11])), p[12], p[13], p[14])
    for n in ('szoboszlai',): show(n)
    for c in clubs:
        b = sorted((players[i][9] for i in c['sq']), reverse=True); c['o'] = sum(b[:14]) / 14
    for l in leagues: print(l['id'], [(c['code'], round(c['o'], 1), len(c['sq'])) for c in sorted((c for c in clubs if c['lg'] == l['id']), key=lambda c: -c['o'])])
    print([(n['code'], round(sum(sorted((players[i][9] for i in n['sq']), reverse=True)[:12]) / 12, 1), len(n['sq'])) for n in nts])
