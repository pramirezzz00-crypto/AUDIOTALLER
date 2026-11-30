function appConfirm({title = 'Confirmar acción', message, detail = '', confirmLabel = 'Confirmar', danger = true} = {}) {
    let dialog = document.getElementById('appConfirmDialog');
    if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.id = 'appConfirmDialog';
        dialog.className = 'app-confirm';
        dialog.innerHTML = `<div class="app-confirm-icon" aria-hidden="true">!</div>
          <h2 class="app-confirm-title"></h2><p class="app-confirm-message"></p>
          <p class="app-confirm-detail"></p><div class="app-confirm-actions">
            <button type="button" class="alt" data-confirm-cancel>Cancelar</button>
            <button type="button" data-confirm-accept></button></div>`;
        document.body.append(dialog);
    }
    dialog.querySelector('.app-confirm-title').textContent = title;
    dialog.querySelector('.app-confirm-message').textContent = message || '';
    const detailNode = dialog.querySelector('.app-confirm-detail');
    detailNode.textContent = detail;
    detailNode.hidden = !detail;
    const accept = dialog.querySelector('[data-confirm-accept]');
    accept.textContent = confirmLabel;
    accept.classList.toggle('danger', danger);
    return new Promise(resolve => {
        let answer = false;
        const finish = value => {
            answer = value;
            if (dialog.open) dialog.close();
        };
        const onClose = () => {
            dialog.removeEventListener('close', onClose);
            resolve(answer);
        };
        dialog.addEventListener('close', onClose, {once: true});
        dialog.querySelector('[data-confirm-cancel]').onclick = () => finish(false);
        accept.onclick = () => finish(true);
        dialog.oncancel = event => { event.preventDefault(); finish(false); };
        dialog.showModal();
        accept.focus();
    });
}

// Pedir un texto con la estética de AudioTaller (reemplaza a prompt() del navegador, que mostraba «127.0.0.1 dice…»).
function appPrompt({title = 'Escribí un valor', message = '', value = '', placeholder = '', confirmLabel = 'Aceptar', multiline = false} = {}) {
    let dialog = document.getElementById('appPromptDialog');
    if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.id = 'appPromptDialog';
        dialog.className = 'app-confirm app-prompt';
        dialog.innerHTML = `<form method="dialog"><h2 class="app-confirm-title"></h2><p class="app-confirm-message"></p>
          <div class="app-prompt-field"></div><div class="app-confirm-actions">
            <button type="button" class="alt" data-prompt-cancel>Cancelar</button><button type="submit" data-prompt-accept></button></div></form>`;
        document.body.append(dialog);
    }
    dialog.querySelector('.app-confirm-title').textContent = title;
    const msg = dialog.querySelector('.app-confirm-message'); msg.textContent = message; msg.hidden = !message;
    const field = document.createElement(multiline ? 'textarea' : 'input');
    field.value = value ?? ''; field.placeholder = placeholder; field.className = 'app-prompt-input';
    dialog.querySelector('.app-prompt-field').replaceChildren(field);
    dialog.querySelector('[data-prompt-accept]').textContent = confirmLabel;
    return new Promise(resolve => {
        let answer = null;
        dialog.querySelector('form').onsubmit = event => { event.preventDefault(); answer = field.value; dialog.close(); };
        dialog.querySelector('[data-prompt-cancel]').onclick = () => dialog.close();
        dialog.oncancel = event => { event.preventDefault(); dialog.close(); };
        dialog.addEventListener('close', () => resolve(answer), {once: true});
        dialog.showModal(); field.focus(); field.select?.();
    });
}
// Aviso simple con un solo botón (reemplaza a alert()).
function appAlert({title = 'Aviso', message = '', detail = ''} = {}) {
    const answer = appConfirm({title, message, detail, confirmLabel: 'Entendido', danger: false});
    const cancel = document.querySelector('#appConfirmDialog [data-confirm-cancel]');
    if (cancel) cancel.hidden = true;
    return answer.then(() => { if (cancel) cancel.hidden = false; });
}
// Los avisos nativos que queden (por ejemplo, de código nuevo) también usan la ventana propia, sin bloquear.
window.alert = message => { appAlert({message: String(message ?? '')}); };

// Listas desplegables («Más», «Crear proyecto», menús de acciones): se cierran al hacer clic afuera o con Escape.
document.addEventListener('pointerdown', event => {
    document.querySelectorAll('details[open]').forEach(menu => {
        if (menu.contains(event.target)) return;
        if (!menu.querySelector(':scope > summary')) return;
        // Solo los menús flotantes; los acordeones de contenido (Configuración avanzada, etc.) quedan abiertos.
        if (menu.matches('.menu, .home-create-menu, [data-menu], .mk-menu, .dropdown') || getComputedStyle(menu.querySelector(':scope > summary')).cursor === 'pointer' && menu.querySelector(':scope > :not(summary)')?.matches('.menu-list, [role=menu], .home-project-options, .dropdown-list')) menu.open = false;
    });
}, true);
document.addEventListener('keydown', event => {
    if (event.key === 'Escape') document.querySelectorAll('details.menu[open], details.home-create-menu[open], details[data-menu][open]').forEach(menu => menu.open = false);
});
// Al elegir una opción del menú, el menú se cierra.
document.addEventListener('click', event => {
    const item = event.target.closest('details.menu .menu-list button, details.menu .menu-list a, details.home-create-menu [role=menuitem]');
    if (item) item.closest('details').open = false;
});
