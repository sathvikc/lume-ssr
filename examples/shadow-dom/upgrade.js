class RequestCard extends HTMLElement {
    connectedCallback() {
        // Keep the parser-created root and its already edited controls.
        const root = this.shadowRoot;
        if (!root || this.enhanced) return;
        this.enhanced = true;
        const input = root.querySelector('input[name=units]');
        const output = root.querySelector('output');
        const update = () => { output.textContent = 'Units selected: ' + input.value; };
        input.addEventListener('input', update);
        output.hidden = false;
        update();
    }
}
customElements.define('request-card', RequestCard);
