#!/usr/bin/env python3
"""
Песни боя — в хранилище (TASK-254): оттуда их берут приложение и админка.

  make music-upload ENV=uat
  python3 tools/music/upload.py uat [каталог с папками-альбомами, по умолчанию services/front/build/music]

Альбомы, песни и названия — в tools/music/albums.json. Файл ищется как <каталог>/<альбом>/<песня>.mp3;
нет его — остаётся версия, которая уже в хранилище. В имени в хранилище есть версия (хеш содержимого):
music/<альбом>/<песня>-<версия>.mp3, поэтому файлы не перезаписываются. Последним пишется список
music/albums.json. Ничего не удаляется. Чтение кешируется на 4 часа: новый список виден не сразу.

Песни собирает services/front/tool/generate_viking_music.py.

Ключ — вне репозитория: ../secret/keys/garage/<окружение>.env (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY). Нужна программа aws.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PREFIXES = {"uat": "uat/", "prod": ""}
PUBLIC = "https://media.beartrando.org/"


def main():
    if len(sys.argv) not in (2, 3) or sys.argv[1] not in PREFIXES:
        sys.exit(__doc__)
    stage = sys.argv[1]
    source = sys.argv[2] if len(sys.argv) == 3 else os.path.join(HERE, "../../services/front/build/music")
    prefix = PREFIXES[stage] + "music/"

    env = {**os.environ, "AWS_DEFAULT_REGION": "garage", "AWS_PAGER": ""}
    with open(os.path.join(HERE, "../../../secret/keys/garage", stage + ".env")) as file:
        env.update(line.strip().split("=", 1) for line in file if "=" in line and not line.startswith("#"))

    def s3api(*args):
        return subprocess.run(["aws", "--endpoint-url", "https://s3.beartrando.org", "s3api", *args, "--bucket", "media"],
                              env=env, stdout=subprocess.PIPE, check=True).stdout

    def put(key, path, kind):
        s3api("put-object", "--key", key, "--body", path, "--content-type", kind)
        print("загружен:", PUBLIC + key)

    listing = json.loads(s3api("list-objects-v2", "--prefix", prefix) or b"{}")
    stored = {item["Key"][len(prefix):-len(".mp3")]: item["LastModified"]
              for item in listing.get("Contents", []) if item["Key"].endswith(".mp3")}

    with open(os.path.join(HERE, "albums.json")) as file:
        albums = json.load(file)["albums"]

    for album in albums:
        for track in album["tracks"]:
            name = "%s/%s" % (album["name"], track.pop("name"))
            path = os.path.join(source, name + ".mp3")
            if os.path.exists(path):
                with open(path, "rb") as file:
                    track["id"] = "%s-%s" % (name, hashlib.sha256(file.read()).hexdigest()[:8])
                if track["id"] not in stored:
                    put(prefix + track["id"] + ".mp3", path, "audio/mpeg")
            else:
                versions = [key for key in stored if key[:-9] == name]
                if not versions:
                    sys.exit("нет ни файла %s, ни версии в хранилище" % path)
                track["id"] = max(versions, key=stored.get)

    with tempfile.NamedTemporaryFile("w", suffix=".json") as file:
        json.dump({"albums": albums}, file, ensure_ascii=False, indent=2)
        file.flush()
        put(prefix + "albums.json", file.name, "application/json")


if __name__ == "__main__":
    main()
