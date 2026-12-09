import re, datetime

def sig_from_mft(path):
    t = open(path, 'rb').read().decode('latin1')
    m = re.search(r'Signature=([0-9a-f]{64})', t)
    h = re.search(r'MASFile=([^ ]+) ([0-9a-f]{64})', t)
    ver = re.search(r'Version=([0-9.]+)', t)
    name = re.search(r'Name=([^\x00]+)', t)
    date = re.search(r'Date=(\d+)', t)
    dt = None
    if date:
        ft = int(date.group(1))
        dt = datetime.datetime(1601, 1, 1) + datetime.timedelta(microseconds=ft / 10)
    return (name.group(1) if name else None, ver.group(1) if ver else None, h.group(2) if h else None, dt)

base = r'D:\SteamLibrary\steamapps\common\Le Mans Ultimate'
for mft, mas in [
    (base + r'\Core\Sounds\default sounds.mft', base + r'\Core\Sounds\Default.mas'),
    (base + r'\Installed\Commentary\RaceDirector\1.0\racedirector.mft', base + r'\Installed\Commentary\RaceDirector\1.0\RaceDirector.mas'),
]:
    name, ver, digest, date = sig_from_mft(mft)
    data = open(mas, 'rb').read(4096)
    off = data.find(bytes.fromhex(digest))
    print(f"{mas.split(chr(92))[-1]:22} component={name} v{ver}")
    print(f"  mft digest={digest}")
    print(f"  digest found in header at offset=0x{off:X} ({off})")
    print(f"  component Date (FILETIME) -> {date}")
    print()
