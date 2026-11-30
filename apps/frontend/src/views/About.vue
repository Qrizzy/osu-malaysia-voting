<template>
  <v-row class="about">
    <v-col cols="12" sm="10" offset-sm="1" md="8" offset-md="2" lg="6" offset-lg="3">
      <v-card>
        <v-img :aspect-ratio="1280 / 400" src="../assets/banner.png" alt="osu! Malaysia Top 15 Voting banner"></v-img>
        <v-card-title>About the Malaysian voting</v-card-title>

        <v-card-subtitle class="pb-0">Short summary</v-card-subtitle>
        <v-card-text class="text--primary">
          The osu! Malaysia Top Players Archive preserves every annual community poll since 2014 to celebrate the best performing Malaysian osu! players each year. Voting for 2026 is hosted on
          <a href="https://omy.sh145.site" target="_blank" rel="noopener noreferrer" class="orange--text text--lighten-2 font-weight-bold">omy.sh145.site</a>, and once voting closes, this site will showcase the official <b>2026 Top 15</b> placements (with no honorable mentions).

          <v-expansion-panels focusable class="my-6">
            <v-expansion-panel>
              <v-expansion-panel-header class="font-weight-bold">
                <div class="d-flex align-center pr-2">
                  <v-icon color="#ffb347" class="mr-3 flex-shrink-0">mdi-calculator-variant</v-icon>
                  <span style="line-height: 1.35;">Scoring Formula &amp; Point Calculation</span>
                </div>
              </v-expansion-panel-header>
              <v-expansion-panel-content class="pt-3">
                <ul>
                  <li class="mb-2">
                    Players are awarded points from <b>1st – 10th</b> placement linearly:<br>
                    <code>10p, 9p, 8p, 7p, 6p, 5p, 4p, 3p, 2p, 1p</code>
                  </li>
                  <li class="mb-2">
                    <b>Outlier Trimming:</b> One instance of the highest and one instance of the lowest voted placement are removed from every player.<br>
                    <span class="grey--text text--lighten-1 caption">
                      Example: If a player receives point votes of <code>1-5-2-5-3-1-9-10-10-7-6</code>, one each of the <code>1p</code> and <code>10p</code> votes are removed, leaving <code>5-2-5-3-1-9-10-7-6</code>. This enhances accuracy and discourages "boosting" votes.
                    </span>
                  </li>
                  <li>
                    The remaining points are totalled up, and the player with the highest total earns the top spot.
                  </li>
                </ul>
              </v-expansion-panel-content>
            </v-expansion-panel>

            <v-expansion-panel>
              <v-expansion-panel-header class="font-weight-bold">
                <div class="d-flex align-center pr-2">
                  <v-icon color="#ffb347" class="mr-3 flex-shrink-0">mdi-gavel</v-icon>
                  <span style="line-height: 1.35;">Voting Rules &amp; Eligibility Criteria</span>
                </div>
              </v-expansion-panel-header>
              <v-expansion-panel-content class="pt-3">
                <h4 class="mb-1">Candidate Eligibility</h4>
                <ul class="mb-3">
                  <li>Must possess the <b>Malaysian flag</b> on their osu! profile.</li>
                  <li>Must be within the <b>top 150 countrywide</b> by the end of the voting period (meeting the minimum pp threshold of the #150 Malaysian player).</li>
                  <li>Must not be inactive throughout the entirety of the voting year.</li>
                </ul>

                <h4 class="mb-1">Voter &amp; List Requirements</h4>
                <ul class="mb-3">
                  <li><b>Anyone from any country can vote!</b></li>
                  <li>Your osu! account must be created prior to the voting cutoff date (before November 1st of the voting year).</li>
                  <li>Your list must contain <b>EXACTLY 10 players</b>—no more, no less. If you wish to mention Honorable Mentions, please share them in the forum thread.</li>
                  <li>Your list <b>cannot contain yourself</b>.</li>
                </ul>

                <h4 class="mb-1">Guidelines &amp; Fair Play</h4>
                <ul class="mb-3">
                  <li>Please vote strictly based on a player's <b>performance during the current voting year</b>. Past years' achievements stay in their respective years.</li>
                  <li><b>Troll voting</b> (disregarding player skill or voting for completely inactive players) will be voided. If your list contains controversial or unpopular placements, it is advised to write a few sentences in the forum post explaining your reasoning.</li>
                  <li>You can freely change and update your votes on the website throughout the voting phase. The voting section will close automatically at the deadline.</li>
                </ul>

                <v-alert dense outlined type="info" color="#ffb347" class="mt-3 mb-0 caption">
                  We reserve the right to veto any votes that do not abide by the rules stated above. Should there be any rule changes, a notification will be sent to the osu! Malaysia Discord Server. For inquiries, please contact <b>qrizzy</b> on Discord.
                </v-alert>
              </v-expansion-panel-content>
            </v-expansion-panel>
          </v-expansion-panels>

          <v-divider class="mt-6"></v-divider>
          <v-timeline dense>
            <v-timeline-item fill-dot large color="#ffb347" class="font-weight-bold">
              <template v-slot:icon>
                <v-icon class="text-h3" color="#1a1a1a">mdi-information</v-icon>
              </template>

              <v-row>
                <v-col>Voting timeline</v-col>
              </v-row>
            </v-timeline-item>

            <v-timeline-item color="#ffb347">
              <v-row>
                <v-col cols="12" sm="3" class="pb-0 pb-sm-3"><b>01.12.26</b></v-col>
                <v-col cols="12" sm="9" class="pt-1 pt-sm-3">Voting opens</v-col>
              </v-row>
            </v-timeline-item>
            <v-timeline-item color="#fed673">
              <v-row>
                <v-col cols="12" sm="3" class="pb-0 pb-sm-3"><b>31.12.26</b></v-col>
                <v-col cols="12" sm="9" class="pt-1 pt-sm-3">Voting ends</v-col>
              </v-row>
            </v-timeline-item>
            <v-timeline-item color="grey">
              <v-row>
                <v-col cols="12" sm="3" class="pb-0 pb-sm-3"><b>31.12.26</b></v-col>
                <v-col cols="12" sm="9" class="pt-1 pt-sm-3">Video production starts if we have an editor</v-col>
              </v-row>
            </v-timeline-item>
            <v-timeline-item color="grey">
              <v-row>
                <v-col cols="12" sm="3" class="pb-0 pb-sm-3"><b>15.1.2027</b></v-col>
                <v-col cols="12" sm="9" class="pt-1 pt-sm-3">Results out and hopefully video too</v-col>
              </v-row>
            </v-timeline-item>
          </v-timeline>
          <v-divider class="mb-6"></v-divider>

        </v-card-text>
      </v-card>
    </v-col>
  </v-row>
</template>
