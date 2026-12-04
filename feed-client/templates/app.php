<?php
/**
 * Squelette de l'outil. Variables disponibles : $boot (données), $css (styles), $fullscreen.
 * Le contenu est placé dans un Shadow DOM déclaratif : le thème ne peut pas en modifier l'apparence.
 */
defined( 'ABSPATH' ) || exit;
?>
<script type="application/json" id="fc-boot"><?php echo wp_json_encode( $boot, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ); ?></script>
<div id="fc-app" class="fc-app<?php echo $fullscreen ? ' full' : ''; ?>"><template shadowrootmode="open"><style><?php echo $css; // phpcs:ignore WordPress.Security.EscapeOutput -- feuille de style de l'extension ?></style>
<div class="wrap">
  <div class="appbar">
    <div class="l" id="appbarL"></div>
    <div class="r" id="appbarR"></div>
  </div>
  <header>
    <div>
      <p class="eyebrow">Feed prévisionnel Instagram</p>
      <h1 id="title"><?php echo esc_html( $boot['feedName'] ); ?></h1>
    </div>
    <ul class="stats" id="stats"></ul>
  </header>

  <nav class="tabs" id="tabs" aria-label="Aller à un mois"></nav>

  <div class="delmonth" id="delmonthPanel" hidden>
    <label for="delmonthSel">Mois à supprimer</label>
    <select id="delmonthSel"></select>
    <span class="meta" id="delmonthInfo"></span>
    <button class="btn danger" id="delmonthYes" type="button">Supprimer définitivement</button>
    <button class="btn ghost" id="delmonthNo" type="button">Annuler</button>
  </div>
  <div class="toolbar" id="ownerbar" hidden>
    <p class="hint">Glisse une image ou une vidéo sur une case. Fais glisser une case pour la déplacer. Clique pour ouvrir sa fiche.</p>
    <div class="tools">
      <button class="btn ghost" id="add" type="button">Ajouter une case</button>
      <button class="btn danger" id="delmonthBtn" type="button">Supprimer un mois</button>
      <label class="swatch" for="ccolor"><input id="ccolor" type="color" value="#2f5d62"> <span class="clabel"></span></label>
      <div class="seg" role="group" aria-label="Format des cases">
        <button id="r34" type="button" aria-pressed="true">3:4</button>
        <button id="r11" type="button" aria-pressed="false">1:1</button>
      </div>
    </div>
  </div>
  <p class="hint" id="viewerhint" hidden></p>

  <section class="todo-panel" id="todoPanel" aria-labelledby="todoTitle"><h2 id="todoTitle">À valider <span class="n" id="todoCount">0</span></h2><ul class="todo-list" id="todoList"></ul></section>
  <div class="status" id="status" role="status"></div>
  <div class="legend"><span><i></i><b class="clabel" style="font-weight:inherit"></b></span><span>▶ Reel</span><span class="k-todo">À valider</span><span class="k-ok">✓ Validé</span><span class="k-fix">✎ À modifier</span><span>Plus récent en haut à gauche</span></div>
  <main class="grid" id="grid"></main>
</div>

<nav class="timeline" id="timeline" aria-label="Mois du feed"></nav>
<dialog id="dlg" aria-labelledby="dlgTitle">
  <button class="close" id="close" type="button" aria-label="Fermer">×</button>
  <div class="sheet" id="sheet"></div>
</dialog>
<input type="file" id="picker" accept="image/*,video/*" hidden>
</template></div>
