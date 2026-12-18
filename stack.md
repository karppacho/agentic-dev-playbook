# Инструменты процесса

Это сторонние инструменты. Их исходники, навыки, агенты, хуки и настройки в репозиторий не включены.

| Инструмент | Для чего используется |
| --- | --- |
| [Claude Code](https://code.claude.com/docs/en/overview) | Ведёт основной диалог, поручает независимые пакеты исполнителям и запускает инструкции из папок навыков. |
| [Библиотека навыков Anthropic](https://github.com/anthropics/skills) | Служит справочником по структуре навыка и способам описать условия его запуска. |
| [ECC](https://github.com/affaan-m/ECC) | Помогает координатору выбрать проверку под задачу, например оценить влияние правки на соседний модуль. |
| [Archify](https://github.com/tt-a1i/archify) | Помогает разобрать схему процесса, найти пропущенные переходы и явно показать точки принятия решения. |
| [Serena](https://github.com/oraios/serena) | Находит определения и места использования символов, чтобы до правки оценить, какие потребители затронуты. |

## Сторонние навыки Superpowers

В проектах также применялись адаптации четырёх навыков [Superpowers](https://github.com/obra/superpowers). Таблица ведёт к оригиналам. Проектные версии остались в закрытых рабочих копиях.

| Навык | Для чего используется |
| --- | --- |
| [executing-plans](https://github.com/obra/superpowers/blob/main/skills/executing-plans/SKILL.md) | Помогает выполнять согласованный план по шагам и отмечать отклонения, которые требуют решения. |
| [systematic-debugging](https://github.com/obra/superpowers/blob/main/skills/systematic-debugging/SKILL.md) | Помогает воспроизвести ошибку и найти этап, на котором возникает расхождение. |
| [test-driven-development](https://github.com/obra/superpowers/blob/main/skills/test-driven-development/SKILL.md) | Связывает изменение поведения с тестом, который сначала воспроизводит проблему, а после исправления проходит. |
| [verification-before-completion](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md) | Помогает сверить заявление о готовности со свежим результатом проверки нужной версии. |

[Восемь навыков этого репозитория](README.md#навыки-claude-code) можно переносить в проект по отдельности. Для запуска сканера достаточно Node.js и Git.
