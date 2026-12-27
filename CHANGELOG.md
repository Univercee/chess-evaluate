# Changelog

## [1.10.0](https://github.com/Univercee/chess-evaluate/compare/v1.9.1...v1.10.0) (2026-12-27)


### Features

* **landing:** Shade comments above the board on phones ([d99f570](https://github.com/Univercee/chess-evaluate/commit/d99f5701406a73d2e09a7ef249d884695242ec42))
* **review:** Show plays the line a move's comment tells about on the board ([833e353](https://github.com/Univercee/chess-evaluate/commit/833e35379a883c9f8abeab6f603fcd9bd1e62e1a))
* **review:** Show plays the line a move's comment tells about on the board ([efcbd32](https://github.com/Univercee/chess-evaluate/commit/efcbd325f72c5260af8d58c31145c0156d251235))


### Bug Fixes

* **analysis:** the live evaluation sees draws by repetition ([e4a333f](https://github.com/Univercee/chess-evaluate/commit/e4a333f042455a616bcdadcc7c9b110d0cd24e18))
* **review:** pieces can be dragged after pausing a comment's line ([34787bc](https://github.com/Univercee/chess-evaluate/commit/34787bc6889d842d4d391c421f4ff71053b2e97f))

## [1.9.1](https://github.com/Univercee/chess-evaluate/compare/v1.9.0...v1.9.1) (2026-12-27)


### Performance

* the home page loads half the JavaScript before it shows ([0defcf4](https://github.com/Univercee/chess-evaluate/commit/0defcf4e3470d2aea500eb263c21e9abd285f3ea))

## [1.9.0](https://github.com/Univercee/chess-evaluate/compare/v1.8.0...v1.9.0) (2026-12-27)


### Features

* **review:** moves are classified by the review server ([d164679](https://github.com/Univercee/chess-evaluate/commit/d164679212cfd48d632a6f17412608f5f041dae6))
* **review:** Shade comments on reviewed moves, and the review runs on a server ([4c6dbad](https://github.com/Univercee/chess-evaluate/commit/4c6dbad51d6c745250150a3d20caf69f7afaa402))
* **review:** Shade explains the tactics a move allows, misses or plays ([350c8f4](https://github.com/Univercee/chess-evaluate/commit/350c8f4e1ad590fef48bde7f72788caef87806dc))
* **review:** Shade names an ignored threat and more tactics, and stays silent without one ([2dadfee](https://github.com/Univercee/chess-evaluate/commit/2dadfee95b497ee5aefadb7de6acbf005772a1dc))
* **review:** Shade, an ink-spirit mascot, comments on every reviewed move ([0bc91ba](https://github.com/Univercee/chess-evaluate/commit/0bc91ba4cdd83e26e75def86fd311f83031069f8))
* the header is transparent while the page is scrolled to the very top ([e970467](https://github.com/Univercee/chess-evaluate/commit/e9704670d2767551ad979fe5a791fe5b1c59ee9b))


### Bug Fixes

* **analysis:** resizing past the wide layout no longer clears the importer ([98484ca](https://github.com/Univercee/chess-evaluate/commit/98484ca74f8438d91f09e3540e8a5cfd35cdae19))
* **review:** a cached review made with older rules is dropped also when opened right away ([c7cbdad](https://github.com/Univercee/chess-evaluate/commit/c7cbdadf1f6cf9246d7eb11d0f882974000a7e4c))
* **review:** a calm move is at most a mistake, a loss of 30+ is always a blunder ([8453e71](https://github.com/Univercee/chess-evaluate/commit/8453e71cc6e87e0052bde1b3ab584afea33cab80))
* **review:** a review that failed on the server is sent again without searching the game again ([5fe35ef](https://github.com/Univercee/chess-evaluate/commit/5fe35ef2f66d56ec880a4cd12391db657a6e4969))
* **review:** an unexpected answer from the review server no longer breaks Shade's card ([cfcfca1](https://github.com/Univercee/chess-evaluate/commit/cfcfca1bb89b9697145d1c943f18983b493e1128))
* **review:** Shade's burst plays again when the next move brings the same strong emotion ([232e943](https://github.com/Univercee/chess-evaluate/commit/232e9438d64a478012c02141e8002a0a7c075982))

## [1.8.0](https://github.com/Univercee/chess-evaluate/compare/v1.7.1...v1.8.0) (2026-12-23)


### Features

* **analysis:** say which engine is faster in the engine picker ([1223048](https://github.com/Univercee/chess-evaluate/commit/12230488a0af4e9a3d6bb083b385e9ec5238f159))
* **analysis:** show only the best line while the mover gets mated ([ffb8000](https://github.com/Univercee/chess-evaluate/commit/ffb8000c2479309a6435615217d728b3232defb8))
* **analysis:** show only the engine lines worth playing ([99a1dbe](https://github.com/Univercee/chess-evaluate/commit/99a1dbea86956703c80f65214a337b605904fa8a))
* **board:** choose the promoted piece, above the board's layers ([12091f3](https://github.com/Univercee/chess-evaluate/commit/12091f36239851268f36471869f222ec6842a6bc))
* **board:** show the pieces each player took under their name ([4f6c91d](https://github.com/Univercee/chess-evaluate/commit/4f6c91d812c0186a5122b6de51adce3dcb344a04))
* stricter blunders and misses, promotion choice and captured pieces ([01e02d9](https://github.com/Univercee/chess-evaluate/commit/01e02d983a69c87e09303fd51a774a5b0c1827c9))


### Bug Fixes

* **analysis:** drop the time estimate from the review dialog ([456ac00](https://github.com/Univercee/chess-evaluate/commit/456ac00ffce114aa2d2948e05c89b895912d0fe1))
* **analysis:** the game review always runs Stockfish 19 Lite ([46cf2f5](https://github.com/Univercee/chess-evaluate/commit/46cf2f524e3a42f6f0b71ed3c5da4013a3293b5c))
* **board:** captured pieces from a drawn set of small icons ([396d368](https://github.com/Univercee/chess-evaluate/commit/396d368be0b07aa4d3a77734cfd395ac107cfd6a))
* **board:** captured pieces overlap more, their groups closer ([8adfdd4](https://github.com/Univercee/chess-evaluate/commit/8adfdd4271c7453bacab630cfd75c1a0f1c4b404))
* **board:** captured pieces with bold inner lines, at 18px ([e8e7255](https://github.com/Univercee/chess-evaluate/commit/e8e7255b3afecbea45094e651d916a94024c2e86))
* **board:** captured pieces' inner lines in the buttons' gray ([6f0efb7](https://github.com/Univercee/chess-evaluate/commit/6f0efb7b493c1b0f49851c39036a653ff26060d5))
* **board:** no dark outline on the white captured-piece icons ([a64f0be](https://github.com/Univercee/chess-evaluate/commit/a64f0be84422b233e2a2af51a4f50b598394fe86))
* **board:** overlapping black captured pieces no longer show double lines ([2499ff9](https://github.com/Univercee/chess-evaluate/commit/2499ff9af281a40851707500285d50d3d23c7680))
* **board:** plain captured-piece icons, the opening beside the name ([58fe272](https://github.com/Univercee/chess-evaluate/commit/58fe272f732981aa94c30f0f6678550d40468ead))
* **board:** player rows keep their height on phones ([55376cd](https://github.com/Univercee/chess-evaluate/commit/55376cd514458bf078250d984161cc6cfb76e842))
* **board:** the board's letters and digits can't be selected ([ec8cab9](https://github.com/Univercee/chess-evaluate/commit/ec8cab90c3ed047c6dd88094b8cdf800f2ab05ea))
* **board:** the promotion choice closes for good, and counts no drop ([19972e2](https://github.com/Univercee/chess-evaluate/commit/19972e21baa6b45a14a482b9d750b15c1cde6be2))
* **play:** call the bot mode "Against the bot" in Russian too ([78a97e9](https://github.com/Univercee/chess-evaluate/commit/78a97e9bb6d3b96c6f1cc729bdd0943cb0a1830c))
* **review:** a blunder is any loss of 20+ win-% ([4a1bbcd](https://github.com/Univercee/chess-evaluate/commit/4a1bbcd907b1bdd8e470cf36dcbd4666535a934a))
* **review:** a blunder leaves the opponent ahead or the game level ([848906c](https://github.com/Univercee/chess-evaluate/commit/848906c5de437f29a20a12582a21193158eb240a))
* **review:** measure a miss against the evaluation before the error ([abd39b5](https://github.com/Univercee/chess-evaluate/commit/abd39b5350ea10c7a785f28e4573a27f82de3ff5))


### Reverts

* drop the speed labels from the engine picker ([081fb80](https://github.com/Univercee/chess-evaluate/commit/081fb8011e9ad4c5a28c537e16efd00b395bda6c))

## [1.7.1](https://github.com/Univercee/chess-evaluate/compare/v1.7.0...v1.7.1) (2026-12-23)


### Bug Fixes

* **review:** fewer misses and blunders, closer to Chess.com ([4a332ff](https://github.com/Univercee/chess-evaluate/commit/4a332ffc72dd04ab32b2bdce71f5b75721ef5363))

## [1.7.0](https://github.com/Univercee/chess-evaluate/compare/v1.6.0...v1.7.0) (2026-12-23)


### Features

* **analysis:** the extra lines' arrows and their evaluations are off by default ([6acd8c6](https://github.com/Univercee/chess-evaluate/commit/6acd8c6cf51ff09d40ba6fcf62a5bad8d0061eb2))
* **analysis:** wider previous and next move buttons ([c3f63a9](https://github.com/Univercee/chess-evaluate/commit/c3f63a969130c7cb8ce0ae0e55557240a612adce))


### Bug Fixes

* **analysis:** the review button stays in the sidebar while the review runs ([77cc5fa](https://github.com/Univercee/chess-evaluate/commit/77cc5fae5c8dbf1d538bd7a410cc462066c1b874))
* **analysis:** the review window covers the board and the sidebar, its button stays ([59a177a](https://github.com/Univercee/chess-evaluate/commit/59a177ad5682f5b698f41a77079720e53def598d))
* **analysis:** the review window covers the whole board and shades the sidebar ([73c67f1](https://github.com/Univercee/chess-evaluate/commit/73c67f1027e91208b096989503d1cd70f06d1819))

## [1.6.0](https://github.com/Univercee/chess-evaluate/compare/v1.5.0...v1.6.0) (2026-12-22)


### Features

* **analysis:** an arrow for each best line, with its evaluation on it ([3a76371](https://github.com/Univercee/chess-evaluate/commit/3a763713163c172f3a09b3dbef5d53624b9d606c))
* **analysis:** drop the auto-flip setting ([548f37b](https://github.com/Univercee/chess-evaluate/commit/548f37b8633e0cd19fe4f82916b6b8ec428b40d9))
* **analysis:** game review on the board, its graph and button under the moves ([1f419f4](https://github.com/Univercee/chess-evaluate/commit/1f419f4086dc5adb517ec832d632058acc92fbd8))
* **analysis:** the best lines panel starts collapsed ([1ca4508](https://github.com/Univercee/chess-evaluate/commit/1ca45089c7ff10b7bc3b38c74f9ec2b1f0b7a202))
* **import:** one list of a player's games, shorter buttons, a fresh start after Close game ([9f35f26](https://github.com/Univercee/chess-evaluate/commit/9f35f26a3c79a1e1de9c288e12d164b81096ab9b))
* **play:** choose the game first, hints in the best lines panel, two players at one board ([9d82d69](https://github.com/Univercee/chess-evaluate/commit/9d82d69bb6791ab63626c9ea4f7db4ea5c39ac21))
* review on the board, arrows for all best lines, one game list, two players on Play ([14e55fc](https://github.com/Univercee/chess-evaluate/commit/14e55fcc9c63fa6e13c97dafd8563e9c6b8eb4b3))


### Bug Fixes

* **ui:** visible engine menu arrow on iPhones, thin dark scrollbars in lists ([2611526](https://github.com/Univercee/chess-evaluate/commit/2611526a28240f67752c06928b6819b906ef2d4f))

## [1.5.0](https://github.com/Univercee/chess-evaluate/compare/v1.4.0...v1.5.0) (2026-12-21)


### Features

* **board:** a finger that misses a square by a little still moves there ([0d59a70](https://github.com/Univercee/chess-evaluate/commit/0d59a70c1a64be23e23b5e70c8261179a26c6150))


### Bug Fixes

* **import:** a check for new games keeps the cache and the loading state right ([4ebc4d6](https://github.com/Univercee/chess-evaluate/commit/4ebc4d6d55aa95992531d664325d5595b9f36f9b))
* **import:** new games show up in the list and in Import last game ([70ebc31](https://github.com/Univercee/chess-evaluate/commit/70ebc31b2c966d1e9a0466a6a76236308c386262))
* **import:** new games show up, and touch targets reach past their square ([75a6d07](https://github.com/Univercee/chess-evaluate/commit/75a6d075c9d8925564dd3b6a65c9ce1038300c6b))
* **privacy:** the cookie banner just says the site uses cookies ([01f91ae](https://github.com/Univercee/chess-evaluate/commit/01f91aec8294e3fda82fc1a8eff9ec5c43739e2c))
* **privacy:** the cookie banner just says the site uses cookies ([331d97e](https://github.com/Univercee/chess-evaluate/commit/331d97e01b7df57588b61475a95c275a05014f70))

## [1.4.0](https://github.com/Univercee/chess-evaluate/compare/v1.3.0...v1.4.0) (2026-12-20)


### Features

* **analysis:** a player's opening links to its line on the openings tab ([bc0fda2](https://github.com/Univercee/chess-evaluate/commit/bc0fda284f1a18e4e5918b7900f0c56d1e764fa7))
* **analysis:** each player's opening next to their name and rating ([8927c01](https://github.com/Univercee/chess-evaluate/commit/8927c0164046797acc9623b2ea3af656c8c8c11b))
* **home:** the support card is under the top buttons ([41135b8](https://github.com/Univercee/chess-evaluate/commit/41135b8d506a39a9ea418f024b997051fb9e39ee))
* **home:** the top buttons lead to the analysis, openings and animations ([e2d1da1](https://github.com/Univercee/chess-evaluate/commit/e2d1da14c946a19d45b3d6c6058afa4144ee6d28))
* **openings:** an Openings tab and opening theory in the game review ([3522eef](https://github.com/Univercee/chess-evaluate/commit/3522eeffd6fe7df1c711638d9e8dc22254aec72f))
* **openings:** an Openings tab with a board, book moves and a search ([b33cf1a](https://github.com/Univercee/chess-evaluate/commit/b33cf1ab8b46c8e3e921b67e68227a5e89cf1eba))
* **openings:** opening names in Russian and Chinese ([03a31e3](https://github.com/Univercee/chess-evaluate/commit/03a31e373ffd00562c4a5f0bd86bece21f020b07))
* **review:** opening theory gets its own move class, Book ([92765ab](https://github.com/Univercee/chess-evaluate/commit/92765ab891030d9d4dd42e7728e3e3e321c1041a))
* **review:** the evaluation graph is in the game review panel ([6c27538](https://github.com/Univercee/chess-evaluate/commit/6c2753847cfbad4aa9a6188f7aa10e408b7357e8))
* the board starts right under the header, the page heading is below it ([cf66f86](https://github.com/Univercee/chess-evaluate/commit/cf66f860fa9a8106faa802d15c2864125d6d8840))


### Bug Fixes

* **analysis:** the board shows its letters and numbers ([907a5ed](https://github.com/Univercee/chess-evaluate/commit/907a5ed8078d4817ebd496f8126fcf5a0d65c5fa))
* **profile:** an opening two lines reach is named by the moves as played ([b384049](https://github.com/Univercee/chess-evaluate/commit/b384049b8379ca634ff1c0330fd46266f0234af6))
* the arrow keys step only through the game on the open tab ([f1cc465](https://github.com/Univercee/chess-evaluate/commit/f1cc465e8a11f8cd39a1f9174e04944c85476c45))

## [1.3.0](https://github.com/Univercee/chess-evaluate/compare/v1.2.0...v1.3.0) (2026-12-20)


### Features

* **fx:** Already Dead, a new animation for a brilliant rook move ([fb51994](https://github.com/Univercee/chess-evaluate/commit/fb519947b97aad49ea158f0231da37f35f7f86eb))
* **fx:** Already Dead, a new animation for a brilliant rook move ([519cf11](https://github.com/Univercee/chess-evaluate/commit/519cf1167b8b145ec7bf25e0cfba096f4ab42a56))


### Bug Fixes

* **fx:** no hairline seam across the board before the only-move cut opens ([bd96d29](https://github.com/Univercee/chess-evaluate/commit/bd96d2987fc87d42f41c7bf95babe71faf25064d))
* **landing:** a showcase game from a set-up position starts there ([8d6e75e](https://github.com/Univercee/chess-evaluate/commit/8d6e75e96f34888cd5601dc58fc9bfed5da68110))
* **landing:** a showcase game from a set-up position starts there ([bdf5651](https://github.com/Univercee/chess-evaluate/commit/bdf5651bd2185dea2df52eb874fe8c2a579fa1d4))
* **sound:** an effect's later sounds are no longer cut off before they play ([876b486](https://github.com/Univercee/chess-evaluate/commit/876b4860842425a3256a7a81022f13a5a249ab06))

## [1.2.0](https://github.com/Univercee/chess-evaluate/compare/v1.1.0...v1.2.0) (2026-12-18)


### Features

* **admin:** a cover picture for Instagram Reels ([88cf50d](https://github.com/Univercee/chess-evaluate/commit/88cf50d9d5f9118556f1cf353c014375e395ba59))
* **admin:** content plan API, its cells published by linked publications ([af4adc5](https://github.com/Univercee/chess-evaluate/commit/af4adc5425c581bd762fc2fff0e95af7f408ae7a))
* **admin:** content plan tab, publications linked to its posts ([8f98065](https://github.com/Univercee/chess-evaluate/commit/8f980659c584069faad30e892287a9cf9260bc0a))
* **admin:** content plan with publishing from its cells ([6d03140](https://github.com/Univercee/chess-evaluate/commit/6d03140b5bb248b0a5640c1ed1b2085f74b7c70d))
* **admin:** daily views and likes of the linked networks, besides followers ([8f22fc4](https://github.com/Univercee/chess-evaluate/commit/8f22fc48ec93c9c5d91a5e028f7eb3d37b29e2ed))
* **admin:** plan cards say Boosty, Patreon and Telegram give no statistics ([b0841b7](https://github.com/Univercee/chess-evaluate/commit/b0841b708717fc4292d5a83ecbe3f9103518b1ad))
* **admin:** publish a plan cell from its card, with its materials kept as a draft ([3c944a3](https://github.com/Univercee/chess-evaluate/commit/3c944a3e886b6f4e1d1ea8295065462f2dcd45b0))
* **admin:** retry or take back a plan cell's queued or failed publication ([badac5c](https://github.com/Univercee/chess-evaluate/commit/badac5cb236dbf852ff87a7339fed25df3bc0046))
* **admin:** the Social tab's cards chart followers, views and likes ([38f640e](https://github.com/Univercee/chess-evaluate/commit/38f640e1be35cac2af3fb023598974df6d0add44))


### Bug Fixes

* **admin:** a plan cell with a failed publication isn't published a second time ([889f48e](https://github.com/Univercee/chess-evaluate/commit/889f48ec564178362a7242e8bc58abaf73facce6))
* **admin:** a queue in the Social tab, so every unsent publication can be retried or cancelled ([2bce786](https://github.com/Univercee/chess-evaluate/commit/2bce7861763ed84870d7bb6cda699b36013ea049))
* **admin:** cancelling or deleting a plan post takes back its queued publications ([f819bb7](https://github.com/Univercee/chess-evaluate/commit/f819bb7f272c333d50fd254493018ba9b620ef93))
* **admin:** scheduling from a plan cell needs a time ahead, never publishing at once ([fea9276](https://github.com/Univercee/chess-evaluate/commit/fea9276586ef3dd8ffb3403d4a946a9bfb92685f))
* **admin:** the cards' followers survive refused views or likes, and every post counts ([512ab75](https://github.com/Univercee/chess-evaluate/commit/512ab75b23e63d4961a012beb86adc235228c2c2))
* **seo:** the site's page texts come from the repository again ([3445f66](https://github.com/Univercee/chess-evaluate/commit/3445f66065ee3adf8415402dc7792ca7b77f8ec7))
* **seo:** the site's page texts come from the repository again ([58867a7](https://github.com/Univercee/chess-evaluate/commit/58867a718b74fa16a5d4ba9029d855952a7360af))

## [1.1.0](https://github.com/Univercee/chess-evaluate/compare/v1.0.0...v1.1.0) (2026-12-17)


### Features

* "Support the project" link in the footer and on the home page ([12c7377](https://github.com/Univercee/chess-evaluate/commit/12c73776b1d4e4f579503bb9771305f3daa6346c))
* "Support the project" link in the footer and on the home page ([9ed6bd9](https://github.com/Univercee/chess-evaluate/commit/9ed6bd99265720751045a081b9c5e57a209704d2))
* **analysis:** a narrower evaluation bar and a full-width graph on phones ([6208da6](https://github.com/Univercee/chess-evaluate/commit/6208da6c709606e84a3b7a8d729de459b3a8db93))
* **analysis:** the result badges stay 1.5 times longer before going away ([9a21b52](https://github.com/Univercee/chess-evaluate/commit/9a21b52d9eddac64cebdff15c5915bbc6ccc31fb))
* animations page with live demos of the move effects ([6208da6](https://github.com/Univercee/chess-evaluate/commit/6208da6c709606e84a3b7a8d729de459b3a8db93))
* **animations:** choose the move animations per move class and piece ([7ceb0ff](https://github.com/Univercee/chess-evaluate/commit/7ceb0ff9aaaaac90542b4065c9e47fe8f551f007))
* **animations:** filter by move and piece, choose animations, with notifications ([708bf7a](https://github.com/Univercee/chess-evaluate/commit/708bf7a08759b038c4baa7102da1a5c2b3af50ec))
* **animations:** one button layout on every card and in every language ([5902773](https://github.com/Univercee/chess-evaluate/commit/590277347ff6cd2c92333d63d4312356c8d446b2))
* **fx:** choose a move's big animation per move class and piece ([198bf6a](https://github.com/Univercee/chess-evaluate/commit/198bf6ae1bd39c1e1a02468975faa5dc228b4bb8))
* **fx:** impact, a new animation for a brilliant knight move ([250c98e](https://github.com/Univercee/chess-evaluate/commit/250c98ec6e1d613ecec7976adf2ecb8404c140b9))
* **fx:** impact, a new animation for a brilliant knight move ([bde14c5](https://github.com/Univercee/chess-evaluate/commit/bde14c54c6b677e61bbf8546d1a87ea258eb0fe3))
* **fx:** the brilliant knight move's animation is called Crimson Eye ([d4e2cf5](https://github.com/Univercee/chess-evaluate/commit/d4e2cf5d3d42de041dc061d5dbb7cb21c8a95bcb))
* **home:** the showcase board spans its card and the page's width ([9a21b52](https://github.com/Univercee/chess-evaluate/commit/9a21b52d9eddac64cebdff15c5915bbc6ccc31fb))
* **import:** the searched player is first in the game list, with time class icons in color ([6208da6](https://github.com/Univercee/chess-evaluate/commit/6208da6c709606e84a3b7a8d729de459b3a8db93))
* stricter blunder and miss rules, back to the game from a variation, result badges go away ([eb1dc0a](https://github.com/Univercee/chess-evaluate/commit/eb1dc0af4c0bd5af6d6e74bbc1e2770eba7b9189))
* the header tabs collapse into one menu when they don't fit ([6208da6](https://github.com/Univercee/chess-evaluate/commit/6208da6c709606e84a3b7a8d729de459b3a8db93))


### Bug Fixes

* **board:** a tap on a phone no longer loses the selected piece ([a8966c0](https://github.com/Univercee/chess-evaluate/commit/a8966c0f6a3d1ec996a48eb598bf68251231bc56))
* **board:** quick taps on a phone aren't taken for a double-tap zoom ([74acca4](https://github.com/Univercee/chess-evaluate/commit/74acca40e6b1b068e2ba0757c06a64f8a60a17b3))
* **deps:** react-router 7 (security advisories), in-range updates ([019d3d5](https://github.com/Univercee/chess-evaluate/commit/019d3d584e605402c6576b47f56f119c2e29a67c))
* **fx:** the knight waits for the impact when its move is shown again ([4a720dd](https://github.com/Univercee/chess-evaluate/commit/4a720dd36d2a4ee64a0ec14728c75834d6e478ae))
* **import:** Chess.com and Lichess months follow your time zone ([6208da6](https://github.com/Univercee/chess-evaluate/commit/6208da6c709606e84a3b7a8d729de459b3a8db93))
* **review:** accuracy and game rating closer to Chess.com's ([c6f3a4e](https://github.com/Univercee/chess-evaluate/commit/c6f3a4ea1f6fd9446363de2b8ea4c821c547a766))
* **review:** misses after the opponent's mistakes, no blunder without lost material ([790f895](https://github.com/Univercee/chess-evaluate/commit/790f8956e710e343f1be68d901e91e927136f107))
* **review:** taking back a piece a move late no longer makes a brilliant move ([83abf56](https://github.com/Univercee/chess-evaluate/commit/83abf566793248d7efb2d90199f5fb4cf281f842))
* tap-to-move on phones, and a review closer to Chess.com's ([66593bd](https://github.com/Univercee/chess-evaluate/commit/66593bd4c1c4ea711bd00f3bb30a600ac88c6a89))
* the settings menu is no longer cut off on small phones ([6208da6](https://github.com/Univercee/chess-evaluate/commit/6208da6c709606e84a3b7a8d729de459b3a8db93))


### Performance

* **review:** game reviews run on several engines at once, about three times faster ([712d59a](https://github.com/Univercee/chess-evaluate/commit/712d59aceafdd0a4e8852aab3266d60c27485c36))
* **review:** game reviews run on several engines at once, about three times faster ([ff4476f](https://github.com/Univercee/chess-evaluate/commit/ff4476f397748b5b06f721d98669e613ea94d8bd))
