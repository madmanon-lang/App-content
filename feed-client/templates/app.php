<?php
/**
 * Squelette de l'espace client. Variables disponibles : $boot (données), $css (styles), $fullscreen.
 * Le contenu est placé dans un Shadow DOM déclaratif : le thème ne peut pas en modifier l'apparence.
 * Chaque onglet a sa section ; app.js ne remplit que l'onglet affiché.
 */
defined( 'ABSPATH' ) || exit;
$tabs = $boot['state']['space']['tabs'];
// L'onglet Stories reste caché au client tant qu'aucune story n'a été ajoutée.
$has_story = in_array( 'story', wp_list_pluck( $boot['state']['tiles'], 'kind' ), true );
?>
<script type="application/json" id="fc-boot"><?php echo wp_json_encode( $boot, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ); ?></script>
<div id="fc-app" class="fc-app<?php echo $fullscreen ? ' full' : ''; ?>"><template shadowrootmode="open"><style><?php echo $css; // phpcs:ignore WordPress.Security.EscapeOutput -- feuille de style de l'extension ?></style>
<header class="top"><div class="top-in">
  <a class="brand" id="brand" href="<?php echo esc_url( home_url( '/' ) ); ?>"><?php if ( $boot['logo'] ) : ?><img src="<?php echo esc_url( $boot['logo'] ); ?>" alt="<?php echo esc_attr( get_bloginfo( 'name' ) ); ?>" height="42" class="skip-lazy no-lazy" data-skip-lazy="1" loading="eager"><?php else : ?><?php echo esc_html( get_bloginfo( 'name' ) ); ?><?php endif; ?></a>
  <nav id="topnav" aria-label="Compte"></nav>
</div></header>

<section class="hero"><div class="hero-card">
  <div>
    <p class="hello">Bonjour <?php echo esc_html( $boot['user']['first'] ); ?>,</p>
    <h1 id="title"><?php echo esc_html( $boot['feedName'] ); ?></h1>
  </div>
  <div class="side" id="heroSide"></div>
</div></section>

<nav class="views" aria-label="Rubriques"><div class="views-in" id="vtabs" role="tablist">
<?php foreach ( $tabs as $t ) : ?>
  <button class="vtab" type="button" role="tab"<?php echo ( 'stories' === $t && ! $has_story && empty( $boot['user']['manage'] ) ) ? ' hidden' : ''; ?> id="tab-<?php echo esc_attr( $t ); ?>" data-v="<?php echo esc_attr( $t ); ?>" aria-controls="v-<?php echo esc_attr( $t ); ?>" aria-selected="false"><?php echo esc_html( $boot['tabsDef'][ $t ] ); ?><span class="b" hidden></span></button>
<?php endforeach; ?>
</div></nav>

<main>
<?php if ( in_array( 'questionnaire', $tabs, true ) ) : ?>
<section class="view" id="v-questionnaire" role="tabpanel" aria-labelledby="tab-questionnaire" hidden><div class="quiz" id="quiz"></div></section>
<?php endif; ?>

<?php if ( in_array( 'strategie', $tabs, true ) ) : ?>
<section class="view" id="v-strategie" role="tabpanel" aria-labelledby="tab-strategie" hidden><div id="strat"></div></section>
<?php endif; ?>

<?php if ( in_array( 'calendrier', $tabs, true ) ) : ?>
<section class="view" id="v-calendrier" role="tabpanel" aria-labelledby="tab-calendrier" hidden>
  <div class="head">
    <div><p class="eyebrow">les posts prévus</p>
      <div class="calnav"><button class="sq" id="calPrev" type="button" aria-label="Mois précédent">‹</button><h2 class="h" id="calTitle"></h2><button class="sq" id="calNext" type="button" aria-label="Mois suivant">›</button></div></div>
    <div class="tools"><button class="btn ghost sm" id="calToday" type="button">Ce mois-ci</button><?php if ( ! empty( $boot['mc'] ) || ! empty( $boot['st'] ) ) : ?><button class="btn ghost sm" id="calMc" type="button" hidden>Programmer les validés</button><?php endif; ?><button class="btn sm mgr" id="calAdd" type="button" hidden>Ajouter un post</button></div>
  </div>
  <?php if ( ! empty( $boot['mc'] ) ) : ?><div class="mcpanel" id="mcPanel" hidden></div><?php endif; ?>
  <div class="legend"><span class="k-todo">À valider</span><span class="k-ok">Validé</span><span class="k-fix">À modifier</span><span><i></i><b class="clabel" style="font-weight:inherit"></b></span><?php if ( in_array( 'stories', $tabs, true ) ) : ?><span class="k-story">Story</span><?php endif; ?></div>
  <div class="cal" id="cal"></div>
  <ul class="agenda" id="agenda"></ul>
  <p class="calsum" id="calSum"></p>
</section>
<?php endif; ?>

<?php if ( in_array( 'feed', $tabs, true ) ) : ?>
<section class="view" id="v-feed" role="tabpanel" aria-labelledby="tab-feed" hidden><div class="narrow">
  <div class="head">
    <div><p class="eyebrow">votre feed Instagram</p><h2 class="h">Feed <em>à valider</em></h2></div>
    <ul class="counts" id="counts"></ul>
  </div>
  <nav class="months" id="months" aria-label="Aller à un mois"></nav>
  <div class="ownerbar" id="ownerbar" hidden>
    <div class="tools">
      <button class="btn" id="add" type="button">Ajouter un post</button>
      <button class="btn ghost" id="xlsBtn" type="button">Importer un Excel</button>
      <a class="linkbtn" id="xlsTpl" href="#" download>Télécharger le modèle</a>
    </div>
    <div class="tools">
      <label class="swatch" for="ccolor"><input id="ccolor" type="color" value="#2f5d62"> <span class="clabel"></span></label>
      <div class="seg" role="group" aria-label="Format des posts">
        <button id="r34" type="button" aria-pressed="true">3:4</button>
        <button id="r11" type="button" aria-pressed="false">1:1</button>
      </div>
      <button class="btn danger sm" id="delmonthBtn" type="button">Supprimer un mois</button>
    </div>
  </div>
  <div class="delmonth" id="delmonthPanel" hidden>
    <label for="delmonthSel" class="lab">Mois à supprimer</label>
    <select id="delmonthSel"></select>
    <span class="meta" id="delmonthInfo"></span>
    <button class="btn danger sm" id="delmonthYes" type="button">Supprimer définitivement</button>
    <button class="btn ghost sm" id="delmonthNo" type="button">Annuler</button>
  </div>
  <p class="hint" id="viewerhint" hidden></p>
  <section class="todo-panel" id="todoPanel" aria-labelledby="todoTitle"><h3 id="todoTitle">À valider <span class="n" id="todoCount">0</span></h3><ul class="todo-list" id="todoList"></ul></section>
  <section class="todo-panel fix-panel" id="fixPanel" aria-labelledby="fixTitle" hidden><h3 id="fixTitle">À modifier <span class="n" id="fixCount">0</span></h3><ul class="todo-list" id="fixList"></ul></section>
  <div class="legend"><span><i></i><b class="clabel" style="font-weight:inherit"></b></span><span>▶ Reel</span><span class="k-todo">À valider</span><span class="k-ok">Validé</span><span class="k-fix">À modifier</span><span>Plus récent en haut à gauche</span></div>
  <div class="grid" id="grid"></div>
</div></section>
<?php endif; ?>

<?php if ( in_array( 'stories', $tabs, true ) ) : ?>
<section class="view" id="v-stories" role="tabpanel" aria-labelledby="tab-stories" hidden><div class="narrow">
  <div class="head">
    <div><p class="eyebrow">vos stories Instagram</p><h2 class="h">Stories <em>à valider</em></h2></div>
    <ul class="counts" id="scounts"></ul>
  </div>
  <nav class="months" id="smonths" aria-label="Choisir un mois"></nav>
  <div class="ownerbar" id="sownerbar" hidden>
    <div class="tools"><button class="btn" id="storyAdd" type="button">Ajouter une story</button></div>
  </div>
  <p class="hint" id="shint"></p>
  <div class="sgrid" id="sgrid"></div>
</div></section>
<?php endif; ?>

<?php if ( in_array( 'stats', $tabs, true ) ) : ?>
<section class="view" id="v-stats" role="tabpanel" aria-labelledby="tab-stats" hidden><div id="stats"></div></section>
<?php endif; ?>
</main>

<div class="status" id="status" role="status" aria-live="polite"></div>
<nav class="timeline" id="timeline" aria-label="Mois du feed"></nav>
<dialog id="dlg" aria-labelledby="dlgTitle">
  <button class="close" id="close" type="button" aria-label="Fermer">×</button>
  <div class="sheet" id="sheet"></div>
</dialog>
<dialog id="vbox" class="vbox" aria-label="Vidéo">
  <button class="close" id="vboxClose" type="button" aria-label="Fermer la vidéo">×</button>
  <div class="vbox-in" id="vboxIn"></div>
</dialog>
<?php if ( in_array( 'stats', $tabs, true ) ) : ?>
<dialog id="bilanDlg" class="bilan-dlg" aria-labelledby="bilanTitle">
  <button class="close" id="bilanClose" type="button" aria-label="Fermer le bilan">×</button>
  <div class="bilan" id="bilan"></div>
</dialog>
<?php endif; ?>
<dialog id="impDlg" aria-labelledby="impTitle">
  <button class="close" id="impClose" type="button" aria-label="Fermer">×</button>
  <div class="imp" id="imp"></div>
</dialog>
<input type="file" id="picker" accept="image/*,video/*,.mov,.mp4,.m4v,.webm,.heic" multiple hidden>
<input type="file" id="xlsPicker" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden>
<input type="file" id="pdfPicker" accept="application/pdf,.pdf" hidden>
</template></div>
