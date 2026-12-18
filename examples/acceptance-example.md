# Приёмка доработки сканера

На одном полном клоне Task manager без словаря число срабатываний снизилось с **619 до 118**. Обе версии вернули код `1`, поскольку в клоне остались совпадения. На самом playbook обновлённый сканер вернул `0`.

## Что проверено

| Команда или источник | Наблюдение |
| --- | --- |
| `git rev-parse --is-shallow-repository` и `git status --short` в Task manager | Клон полный. До и после запуска рабочая копия чистая. |
| `node --test skills/anonymize-check/` | Набор прошёл без пропусков. Новые проверки различают номера и числа, приведения SQL и IPv6, почту и реквизиты в URL. |
| [Сравнение версий на полном клоне](../skills/anonymize-check/README.md) | После исправления снизилось число срабатываний в категориях `phone`, `ip` и `email`. Появилась отдельная категория `credentials-in-url`. |
| `node skills/anonymize-check/scan.mjs .` в playbook | Проверены файлы, индекс, ветки, теги и история Git. Совпадений нет. |

## Как разобраны расхождения

- В [журнале миграций](https://github.com/karppacho/task_manager/blob/main/apps/server/drizzle/meta/_journal.json) числовое поле `when` больше не распознаётся как телефон. В [тестах контактов](https://github.com/karppacho/task_manager/blob/main/apps/server/src/modules/auth/invite-contacts.test.ts) оформленные номера по-прежнему обнаруживаются.
- В [миграции отчётов](https://github.com/karppacho/task_manager/blob/main/apps/server/drizzle/0028_weekly_audiences.sql) выражение `(payload->>'from')::date` больше не даёт ложный IPv6. Сетевые адреса из [тестов DNS](https://github.com/karppacho/task_manager/blob/main/apps/server/src/modules/push/lookup.test.ts) остаются в отчёте.
- В [тестах загрузки файлов через MCP](https://github.com/karppacho/task_manager/blob/main/apps/server/src/mcp/file-download.test.ts) URL с паролем отмечается отдельно. Адреса GitHub для сокрытия личной почты больше не создают предупреждений об авторе и коммитере.

## Граница приёмки

Исправление проверено на перечисленных случаях. Одно значение может встретиться и на диске, и в истории. Оставшиеся 118 строк требуют классификации перед публикацией проверяемого проекта. По этому замеру нельзя судить о числе уникальных секретов или о полноте обнаружения.

[Исходный план](plan-example.md) · [Правила приёмки](../docs/acceptance.md)
