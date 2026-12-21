# media — загрузка медиафайлов в Garage (tools/media/README.md)
.PHONY: media-upload

## Загрузить файл или каталог
## Использование: make media-upload env=prod src=../marketing/ru [to=ssa/ru]
media-upload:
	@tools/media/upload.sh "$(env)" "$(src)" "$(to)"
